const {
  resolvePermissions,
  canAccess,
  userCanAccess,
  isUnrestrictedAdmin,
} = require("../utils/permissions");

const { ALL_SECTION_KEYS, ADMIN_ONLY_SECTION_KEYS } = require("../constants/permissions");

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

const companySections = ALL_SECTION_KEYS.filter(
  (section) => !ADMIN_ONLY_SECTION_KEYS.includes(section)
);

const viewerEmpty = resolvePermissions("viewer", {}, {
  userRole: "user",
  isOwner: false,
});
companySections.forEach((section) => {
  assert(!canAccess(viewerEmpty, section, "read"), `viewer with empty stored cannot read ${section}`);
});

const owner = resolvePermissions("owner", {}, { userRole: "user", isOwner: true });
companySections.forEach((section) => {
  assert(canAccess(owner, section, "read"), `owner can read ${section}`);
  assert(canAccess(owner, section, "write"), `owner can write ${section}`);
});

ADMIN_ONLY_SECTION_KEYS.forEach((section) => {
  assert(!canAccess(owner, section, "read"), `company owner cannot read admin section ${section}`);
});

const operatorEmpty = resolvePermissions("operator", {}, {
  userRole: "user",
  isOwner: false,
});
assert(!canAccess(operatorEmpty, "allOrders", "write"), "operator with empty stored cannot write allOrders");
assert(!canAccess(operatorEmpty, "teamManagement", "read"), "operator with empty stored cannot read teamManagement");

const readOnlyOrders = resolvePermissions(
  "operator",
  { orders: { read: true, write: false } },
  { userRole: "user", isOwner: false }
);
assert(canAccess(readOnlyOrders, "allOrders", "read"), "legacy orders maps to allOrders read");
assert(!canAccess(readOnlyOrders, "allOrders", "write"), "legacy orders read-only denies write");

const readDoesNotGrantWrite = resolvePermissions(
  "viewer",
  { allOrders: { read: true, write: false } },
  { userRole: "user", isOwner: false }
);
assert(
  !canAccess(readDoesNotGrantWrite, "allOrders", "write"),
  "read permission must not grant write permission"
);

const pickupOnlyStored = resolvePermissions(
  "operator",
  { pickup: { read: true, write: false } },
  { userRole: "user", isOwner: false }
);
assert(
  canAccess(pickupOnlyStored, "reversePickup", "read"),
  "reversePickup inherits pickup read when not explicitly stored"
);
assert(
  !canAccess(pickupOnlyStored, "reversePickup", "write"),
  "reversePickup inherits pickup write denial when not explicitly stored"
);

const operatorPartial = resolvePermissions(
  "operator",
  { allOrders: { read: true, write: true }, wallet: { read: true, write: false } },
  { userRole: "user", isOwner: false }
);
assert(
  !canAccess(operatorPartial, "pickupManagement", "read"),
  "partial stored permissions must not fall back to role defaults"
);

const ownerWithTamperedAdminPerms = resolvePermissions(
  "owner",
  {
    update: { read: true, write: true },
    companies: { read: true, write: true },
  },
  { userRole: "user", isOwner: true }
);
assert(
  !canAccess(ownerWithTamperedAdminPerms, "awbManagement", "read"),
  "stored admin permissions are stripped for company users on resolve"
);

const companyOwnerUser = {
  role: "user",
  companyRole: "owner",
  permissions: ownerWithTamperedAdminPerms,
};
assert(
  userCanAccess(companyOwnerUser, "allOrders", "write"),
  "owner bypass grants allOrders write"
);
assert(
  !userCanAccess(companyOwnerUser, "registrationOverview", "read"),
  "userCanAccess blocks admin sections for company owner"
);

const unrestrictedAdmin = {
  role: "admin",
  permissionsManaged: false,
  companyRole: "owner",
  permissions: {},
};
assert(isUnrestrictedAdmin(unrestrictedAdmin), "platform admin owner is unrestricted");
assert(
  userCanAccess(unrestrictedAdmin, "awbManagement", "write"),
  "unrestricted admin has full access"
);

const delegatedLimited = {
  role: "admin",
  companyRole: "operator",
  permissionsManaged: true,
  permissions: resolvePermissions(
    "operator",
    {
      allOrders: { read: true, write: true },
      wallet: { read: true, write: true },
    },
    { permissionsManaged: true, userRole: "admin", isOwner: false }
  ),
};
assert(userCanAccess(delegatedLimited, "allOrders", "read"), "delegated admin can read granted allOrders");
assert(userCanAccess(delegatedLimited, "wallet", "write"), "delegated admin can write granted wallet");
assert(
  !userCanAccess(delegatedLimited, "awbManagement", "read"),
  "delegated admin cannot access unassigned admin sections"
);

const delegatedAdminLegacy = {
  role: "admin",
  companyRole: "operator",
  permissionsManaged: true,
  permissions: resolvePermissions(
    "operator",
    { update: { read: true, write: true } },
    { permissionsManaged: true, userRole: "admin", isOwner: false }
  ),
};
assert(
  userCanAccess(delegatedAdminLegacy, "awbManagement", "write"),
  "delegated admin can access assigned admin sections via legacy update group"
);

const companyMemberLimited = {
  role: "user",
  companyRole: "operator",
  permissions: resolvePermissions(
    "operator",
    {
      allOrders: { read: true, write: true },
      pickupManagement: { read: true, write: false },
    },
    { userRole: "user", isOwner: false }
  ),
};
assert(userCanAccess(companyMemberLimited, "allOrders", "write"), "company member can write granted orders");
assert(userCanAccess(companyMemberLimited, "pickupManagement", "read"), "company member can read granted pickup");
assert(
  !userCanAccess(companyMemberLimited, "pickupManagement", "write"),
  "company member write denied when only read granted"
);
assert(
  !userCanAccess(companyMemberLimited, "wallet", "read"),
  "company member cannot access unassigned wallet"
);

console.log(`Permission tests: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);