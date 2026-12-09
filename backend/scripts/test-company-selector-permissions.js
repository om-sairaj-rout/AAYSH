const { checkAnyPermission, checkPermission } = require("../middlewares/auth.middleware");
const { resolvePermissions } = require("../utils/permissions");
const { COMPANY_SELECTOR_READ_SECTIONS } = require("../constants/permissions");
const {
  buildCompanySelectorFilter,
} = require("../controllers/companyControllers/getCompanySelectorOptions.controllers");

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

const selectorGuard = checkAnyPermission(COMPANY_SELECTOR_READ_SECTIONS, "read");
const fullCompaniesGuard = checkPermission("registrationOverview", "read");

const delegatedWalletRead = {
  role: "admin",
  permissionsManaged: true,
  permissions: resolvePermissions(
    "admin",
    { wallet: { read: true, write: false } },
    { userRole: "admin", isOwner: false, permissionsManaged: true }
  ),
};

const delegatedNoSections = {
  role: "admin",
  permissionsManaged: true,
  permissions: resolvePermissions(
    "admin",
    {},
    { userRole: "admin", isOwner: false, permissionsManaged: true }
  ),
};

const companyWalletReader = {
  role: "user",
  companyRole: "operator",
  companyID: "ACME01",
  permissions: resolvePermissions(
    "operator",
    { wallet: { read: true, write: false } },
    { userRole: "user", isOwner: false }
  ),
};

(async () => {
  const walletSelectorOk = await runMiddleware(selectorGuard, delegatedWalletRead);
  assert(
    walletSelectorOk === 200,
    "delegated admin with wallet read can load company selector"
  );

  const walletFullListDenied = await runMiddleware(
    fullCompaniesGuard,
    delegatedWalletRead
  );
  assert(
    walletFullListDenied === 403,
    "delegated admin with wallet read only cannot load full /companies list"
  );

  const noSectionDenied = await runMiddleware(selectorGuard, delegatedNoSections);
  assert(noSectionDenied === 403, "delegated admin with no section read denied selector");

  const sections = [
    ["rateManagement", { rateManagement: { read: true, write: false } }],
    ["invoiceGeneration", { invoiceGeneration: { read: true, write: false } }],
    ["orderUpdateManagement", { orderUpdateManagement: { read: true, write: false } }],
  ];

  for (const [label, stored] of sections) {
    const user = {
      role: "admin",
      permissionsManaged: true,
      permissions: resolvePermissions("admin", stored, {
        userRole: "admin",
        isOwner: false,
        permissionsManaged: true,
      }),
    };
    const status = await runMiddleware(selectorGuard, user);
    assert(status === 200, `delegated admin with ${label} read can load company selector`);
    const fullDenied = await runMiddleware(fullCompaniesGuard, user);
    assert(
      fullDenied === 403,
      `delegated admin with ${label} read cannot load full /companies`
    );
  }

  const companyUserSelector = await runMiddleware(selectorGuard, companyWalletReader);
  assert(
    companyUserSelector === 200,
    "company team member with wallet read can load company selector"
  );

  assert(
    JSON.stringify(buildCompanySelectorFilter(companyWalletReader)) ===
      JSON.stringify({ companyID: "ACME01" }),
    "company user selector query scoped to own companyID"
  );

  assert(
    JSON.stringify(buildCompanySelectorFilter(delegatedWalletRead)) === JSON.stringify({}),
    "admin selector query is not company-scoped"
  );

  console.log(`Company selector tests: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
})();