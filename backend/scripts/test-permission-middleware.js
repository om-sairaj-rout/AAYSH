const { checkPermission } = require("../middlewares/auth.middleware");
const { resolvePermissions, userCanAccess } = require("../utils/permissions");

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

const viewerUser = {
  role: "user",
  companyRole: "viewer",
  permissions: resolvePermissions(
    "viewer",
    { orders: { read: true, write: false } },
    { userRole: "user", isOwner: false }
  ),
};

const operatorUser = {
  role: "user",
  companyRole: "operator",
  permissions: resolvePermissions(
    "operator",
    { allOrders: { read: true, write: true } },
    { userRole: "user", isOwner: false }
  ),
};

const ownerUser = {
  role: "user",
  companyRole: "owner",
  permissions: resolvePermissions("owner", {}, { userRole: "user", isOwner: true }),
};

const adminUser = {
  role: "admin",
  permissionsManaged: false,
  permissions: {},
};

(async () => {
  const shipDenied = await runMiddleware(
    checkPermission("orders", "write"),
    viewerUser
  );
  assert(shipDenied === 403, "viewer ship (orders write) returns 403");

  const shipAllowed = await runMiddleware(
    checkPermission("orders", "write"),
    operatorUser
  );
  assert(shipAllowed === 200, "operator ship (orders write) returns 200");

  const adminShip = await runMiddleware(
    checkPermission("orders", "write"),
    adminUser
  );
  assert(adminShip === 200, "admin bypasses permission check");

  const viewerRead = await runMiddleware(
    checkPermission("orders", "read"),
    viewerUser
  );
  assert(viewerRead === 200, "viewer can read orders");

  const viewerReadNotWrite = await runMiddleware(
    checkPermission("orders", "write"),
    {
      role: "user",
      companyRole: "viewer",
      permissions: resolvePermissions(
        "viewer",
        { orders: { read: true, write: false } },
        { userRole: "user", isOwner: false }
      ),
    }
  );
  assert(viewerReadNotWrite === 403, "read-only orders does not allow write");

  const ownerUpdateDenied = await runMiddleware(
    checkPermission("update", "read"),
    ownerUser
  );
  assert(ownerUpdateDenied === 403, "company owner cannot access update APIs");

  const ownerSettingsDenied = await runMiddleware(
    checkPermission("settings", "write"),
    ownerUser
  );
  assert(ownerSettingsDenied === 403, "company owner cannot access settings APIs");

  assert(
    !userCanAccess(ownerUser, "companies", "read"),
    "owner userCanAccess denies companies section"
  );

  const assignAwbGuard = checkPermission("allOrders", "write");

  const assignDeniedViewer = await runMiddleware(assignAwbGuard, viewerUser);
  assert(assignDeniedViewer === 403, "assign AWB: viewer (no allOrders write) returns 403");

  const assignAllowedOperator = await runMiddleware(assignAwbGuard, operatorUser);
  assert(
    assignAllowedOperator === 200,
    "assign AWB: operator with allOrders write returns 200"
  );

  const assignAllowedOwner = await runMiddleware(assignAwbGuard, ownerUser);
  assert(assignAllowedOwner === 200, "assign AWB: company owner returns 200");

  const assignAllowedAdmin = await runMiddleware(assignAwbGuard, adminUser);
  assert(assignAllowedAdmin === 200, "assign AWB: unrestricted admin returns 200");

  assert(
    !userCanAccess(operatorUser, "awbManagement", "write"),
    "operator cannot access awbManagement (ship uses allOrders only)"
  );

  const delegatedLimited = {
    role: "admin",
    permissionsManaged: true,
    permissions: resolvePermissions(
      "admin",
      { allOrders: { read: true, write: true } },
      { userRole: "admin", isOwner: false }
    ),
  };
  const assignDelegatedAdmin = await runMiddleware(assignAwbGuard, delegatedLimited);
  assert(
    assignDelegatedAdmin === 200,
    "assign AWB: delegated admin with allOrders write returns 200"
  );

  const walletReadOnlyUser = {
    role: "user",
    companyRole: "viewer",
    permissions: resolvePermissions(
      "viewer",
      { wallet: { read: true, write: false } },
      { userRole: "user", isOwner: false }
    ),
  };

  const walletWriteDenied = await runMiddleware(
    checkPermission("wallet", "write"),
    walletReadOnlyUser
  );
  assert(walletWriteDenied === 403, "wallet read-only cannot write");

  const walletReadAllowed = await runMiddleware(
    checkPermission("wallet", "read"),
    walletReadOnlyUser
  );
  assert(walletReadAllowed === 200, "wallet read-only can read");

  const delegatedInvoiceReadOnly = {
    role: "admin",
    permissionsManaged: true,
    permissions: resolvePermissions(
      "admin",
      {
        invoiceGeneration: { read: true, write: false },
        rateManagement: { read: true, write: false },
      },
      { userRole: "admin", isOwner: false, permissionsManaged: true }
    ),
  };

  const invoicePreviewDenied = await runMiddleware(
    checkPermission("invoiceGeneration", "write"),
    delegatedInvoiceReadOnly
  );
  assert(
    invoicePreviewDenied === 403,
    "invoice read-only cannot use write-guarded preview"
  );

  const invoiceHistoryRead = await runMiddleware(
    checkPermission("invoiceGeneration", "read"),
    delegatedInvoiceReadOnly
  );
  assert(invoiceHistoryRead === 200, "invoice read-only can read history");

  const rateWriteDenied = await runMiddleware(
    checkPermission("rateManagement", "write"),
    delegatedInvoiceReadOnly
  );
  assert(rateWriteDenied === 403, "rate management read-only cannot write");

  const rateReadAllowed = await runMiddleware(
    checkPermission("rateManagement", "read"),
    delegatedInvoiceReadOnly
  );
  assert(rateReadAllowed === 200, "rate management read-only can read");

  const shippingRateUser = {
    role: "user",
    companyRole: "operator",
    permissions: resolvePermissions(
      "operator",
      {
        allOrders: { read: true, write: true },
        rateCalculator: { read: true, write: false },
      },
      { userRole: "user", isOwner: false }
    ),
  };

  const rateCalculatorShip = await runMiddleware(
    checkPermission("rateCalculator", "read"),
    shippingRateUser
  );
  assert(
    rateCalculatorShip === 200,
    "shipping rate calculate does not require rateManagement write"
  );

  const companyOwnerWallet = await runMiddleware(
    checkPermission("wallet", "write"),
    ownerUser
  );
  assert(companyOwnerWallet === 200, "company owner retains full wallet access");

  console.log(`Middleware tests: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();
