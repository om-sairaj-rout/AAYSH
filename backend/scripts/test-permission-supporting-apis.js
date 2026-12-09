const {
  checkAnyPermission,
  checkAnySectionAccess,
} = require("../middlewares/auth.middleware");
const { resolvePermissions } = require("../utils/permissions");
const { COMPANY_SELECTOR_READ_SECTIONS } = require("../constants/permissions");

let passed = 0;
let failed = 0;

const assert = (condition, message) => {
  if (condition) {
    passed += 1;
    return;
  }
  failed += 1;
  console.error(`FAIL: ${message}`);
};

const runMiddleware = (middleware, user) =>
  new Promise((resolve) => {
    const req = { user };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json() {
        resolve(this.statusCode);
      },
    };
    middleware(req, res, () => resolve(200));
  });

const delegated = (stored) => ({
  role: "admin",
  permissionsManaged: true,
  permissions: resolvePermissions("admin", stored, {
    userRole: "admin",
    isOwner: false,
    permissionsManaged: true,
  }),
});

const statusUpdateRead = checkAnyPermission(["uploadReport", "updateStatus"], "read");
const statusUpdateWrite = checkAnyPermission(["uploadReport", "updateStatus"], "write");
const podWrite = checkAnyPermission(["awbManagement", "updateStatus"], "write");
const operationalRead = checkAnyPermission(
  ["allOrders", "pickupManagement", "reversePickup", "orderUpdateManagement"],
  "read"
);
const selectorGuard = checkAnyPermission(COMPANY_SELECTOR_READ_SECTIONS, "read");
const productListAccess = checkAnySectionAccess([
  { section: "productCatalog", action: "read" },
  { section: "orderUpdateManagement", action: "write" },
  { section: "reversePickup", action: "read" },
]);

(async () => {
  const updateStatusOnlyRead = delegated({
    updateStatus: { read: true, write: false },
  });
  assert(
    (await runMiddleware(statusUpdateRead, updateStatusOnlyRead)) === 200,
    "updateStatus read can access status-update read APIs"
  );
  assert(
    (await runMiddleware(statusUpdateWrite, updateStatusOnlyRead)) === 403,
    "updateStatus read-only cannot access status-update write APIs"
  );

  const uploadReportOnly = delegated({
    uploadReport: { read: true, write: true },
  });
  assert(
    (await runMiddleware(statusUpdateRead, uploadReportOnly)) === 200,
    "uploadReport read still accesses status-update read APIs"
  );

  const updateStatusWriteUser = delegated({
    updateStatus: { read: true, write: true },
  });
  assert(
    (await runMiddleware(podWrite, updateStatusWriteUser)) === 200,
    "updateStatus write can upload POD"
  );
  assert(
    (await runMiddleware(podWrite, delegated({ awbManagement: { read: true, write: true } }))) ===
      200,
    "awbManagement write can still upload POD"
  );

  const orderUpdateWriter = delegated({
    orderUpdateManagement: { read: true, write: true },
  });
  assert(
    (await runMiddleware(productListAccess, orderUpdateWriter)) === 200,
    "order update write can list products for editor"
  );
  assert(
    (await runMiddleware(
      productListAccess,
      delegated({ orderUpdateManagement: { read: true, write: false } })
    )) === 403,
    "order update read-only cannot list products without catalog read"
  );

  const reversePickupReader = {
    role: "user",
    companyRole: "operator",
    companyID: "ACME01",
    permissions: resolvePermissions(
      "operator",
      { reversePickup: { read: true, write: false } },
      { userRole: "user", isOwner: false }
    ),
  };
  assert(
    (await runMiddleware(productListAccess, reversePickupReader)) === 200,
    "reversePickup read can list company-scoped products"
  );
  assert(
    (await runMiddleware(operationalRead, reversePickupReader)) === 200,
    "reversePickup read can load operational company context route"
  );

  const allOrdersReader = delegated({ allOrders: { read: true, write: false } });
  assert(
    (await runMiddleware(operationalRead, allOrdersReader)) === 200,
    "allOrders read can load operational company context route"
  );

  assert(
    (await runMiddleware(selectorGuard, delegated({ wallet: { read: true, write: false } }))) ===
      200,
    "wallet read still uses company selector"
  );
  assert(
    (await runMiddleware(
      selectorGuard,
      delegated({ awbTracking: { read: true, write: false } })
    )) === 403,
    "awbTracking alone cannot use company selector"
  );

  console.log(`Supporting API permission tests: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();