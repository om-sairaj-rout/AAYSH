export const GRANULAR_PERMISSION_SECTIONS = {
  dashboard: { label: "Dashboard" },
  allOrders: { label: "All Orders" },
  orderReport: { label: "Order Report" },
  awbTracking: { label: "AWB Tracking" },
  productCatalog: { label: "Product Catalog" },
  rateCalculator: { label: "Rate Calculator" },
  wallet: { label: "Wallet" },
  uploadReport: { label: "Upload Report" },
  excelTemplate: { label: "Excel Template" },
  awbManagement: { label: "AWB Management" },
  delhiveryAwbPool: { label: "Delhivery AWB Pool" },
  serviceabilityManagement: { label: "Serviceability Management" },
  pincodeZoneManagement: { label: "Pincode Zone Management" },
  courierPriorityManagement: { label: "Courier Priority Management" },
  rateManagement: { label: "Rate Management" },
  invoiceGeneration: { label: "Invoice Generation" },
  orderUpdateManagement: { label: "Order Update Management" },
  updateStatus: { label: "Update Status" },
  pickupManagement: { label: "Pickup Management" },
  reversePickup: { label: "Reverse Pickup" },
  supportComplaints: { label: "Support & Complaints" },
  ticketManagement: { label: "Ticket Management" },
  registrationOverview: { label: "Registration Overview" },
  createUserAccount: { label: "Create User Account" },
  editUserProfile: { label: "Edit User Profile" },
  removeUserAccount: { label: "Remove User Account" },
  teamManagement: { label: "Team Management" },
  codRemittance: { label: "COD Remittance" },
  codRemittanceAdmin: { label: "COD Remittance" },
};

export const PERMISSION_SECTIONS = GRANULAR_PERMISSION_SECTIONS;

export const ADMIN_ONLY_SECTIONS = [
  "awbManagement",
  "delhiveryAwbPool",
  "serviceabilityManagement",
  "pincodeZoneManagement",
  "courierPriorityManagement",
  "rateManagement",
  "invoiceGeneration",
  "orderUpdateManagement",
  "updateStatus",
  "ticketManagement",
  "registrationOverview",
  "createUserAccount",
  "editUserProfile",
  "removeUserAccount",
  "codRemittanceAdmin",
];

const LEGACY_TO_GRANULAR_CHILDREN = {
  dashboard: ["dashboard"],
  upload: ["uploadReport", "excelTemplate"],
  orders: [
    "allOrders",
    "orderReport",
    "awbTracking",
    "productCatalog",
    "rateCalculator",
    "wallet",
  ],
  pickup: ["pickupManagement"],
  reversePickup: ["reversePickup"],
  team: ["teamManagement"],
  update: [
    "awbManagement",
    "delhiveryAwbPool",
    "serviceabilityManagement",
    "pincodeZoneManagement",
    "courierPriorityManagement",
    "rateManagement",
    "invoiceGeneration",
    "orderUpdateManagement",
    "updateStatus",
  ],
  settings: ["createUserAccount", "editUserProfile", "removeUserAccount"],
  tickets: ["ticketManagement"],
  companies: ["registrationOverview"],
  support: ["supportComplaints"],
  shipments: ["awbTracking"],
};

const GRANULAR_LEGACY_PARENT = Object.keys(GRANULAR_PERMISSION_SECTIONS).reduce(
  (acc, key) => {
    Object.entries(LEGACY_TO_GRANULAR_CHILDREN).forEach(([legacy, children]) => {
      if (children.includes(key)) acc[key] = legacy;
    });
    return acc;
  },
  {}
);

export const TEAM_PERMISSION_GROUPS = [
  {
    heading: "Main",
    keys: ["dashboard"],
  },
  {
    heading: "Reports",
    keys: [
      "allOrders",
      "orderReport",
      "awbTracking",
      "productCatalog",
      "rateCalculator",
      "wallet",
    ],
  },
  {
    heading: "Upload Management",
    keys: ["uploadReport", "excelTemplate"],
  },
  {
    heading: "Update Management",
    keys: [
      "awbManagement",
      "delhiveryAwbPool",
      "serviceabilityManagement",
      "pincodeZoneManagement",
      "courierPriorityManagement",
      "rateManagement",
      "invoiceGeneration",
      "orderUpdateManagement",
      "updateStatus",
      "codRemittanceAdmin",
    ],
    adminOnly: true,
  },
  {
    heading: "Pickup Details",
    keys: ["pickupManagement", "reversePickup"],
  },
  {
    heading: "COD",
    keys: ["codRemittance"],
  },
  {
    heading: "Support",
    keys: ["supportComplaints"],
  },
  {
    heading: "Settings",
    keys: [
      "ticketManagement",
      "registrationOverview",
      "createUserAccount",
      "editUserProfile",
      "removeUserAccount",
    ],
    adminOnly: true,
  },
  {
    heading: "Company",
    keys: ["teamManagement"],
  },
];

const ALL_SECTION_KEYS = Object.keys(GRANULAR_PERMISSION_SECTIONS);

const COMPANY_SECTIONS = ALL_SECTION_KEYS.filter(
  (key) => !ADMIN_ONLY_SECTIONS.includes(key)
);

export const COMPANY_ROLES = [
  { id: "owner", label: "Owner" },
  { id: "manager", label: "Manager" },
  { id: "operator", label: "Operator" },
  { id: "viewer", label: "Viewer" },
];

const PATH_SECTION_MAP = {
  "/dashboard": "dashboard",
  "/reports/all-orders": "allOrders",
  "/select-courier": "allOrders",
  "/awb": "allOrders",
  "/reports/orders": "orderReport",
  "/orders/awb-tracking": "awbTracking",
  "/catalog/products": "productCatalog",
  "/rate-calculator": "rateCalculator",
  "/wallet": "wallet",
  "/upload/order-reports": "uploadReport",
  "/upload/template": "excelTemplate",
  "/update/AWB": "awbManagement",
  "/update/delhivery-awb": "delhiveryAwbPool",
  "/update/serviceability": "serviceabilityManagement",
  "/update/pincode-zones": "pincodeZoneManagement",
  "/update/courier-priority": "courierPriorityManagement",
  "/update/rates": "rateManagement",
  "/update/invoice-generation": "invoiceGeneration",
  "/update/order-updates": "orderUpdateManagement",
  "/update/status": "updateStatus",
  "/pickup": "pickupManagement",
  "/pickup/reverse": "reversePickup",
  "/contact": "supportComplaints",
  "/admin/tickets": "ticketManagement",
  "/user/registrations": "registrationOverview",
  "/user/companies": "registrationOverview",
  "/user/create-account": "createUserAccount",
  "/user/edit-account": "editUserProfile",
  "/user/remove-account": "removeUserAccount",
  "/company/team": "teamManagement",
  "/cod-remittance": "codRemittance",
  "/update/cod-remittance": "codRemittanceAdmin",
};

export const isUnrestrictedAdmin = (user) =>
  Boolean(user?.role === "admin" && !user?.permissionsManaged);

export const isCompanyOwner = (user) => user?.companyRole === "owner";

export const isAdminCompanyTeamContext = (manager, targetCompanyID) => {
  if (!manager?.companyID || !targetCompanyID) return false;
  const same =
    String(manager.companyID).toUpperCase() ===
    String(targetCompanyID).toUpperCase();
  if (!same) return false;
  return manager.role === "admin";
};

export const hasGlobalDataAccess = (user) => user?.role === "admin";

export const getSectionForPath = (pathname = "") => {
  if (PATH_SECTION_MAP[pathname]) return PATH_SECTION_MAP[pathname];
  const match = Object.entries(PATH_SECTION_MAP).find(([path]) =>
    pathname === path || pathname.startsWith(`${path}/`)
  );
  return match ? match[1] : null;
};

const permissionEntryForSection = (user, section) => {
  if (user?.permissions?.[section]) return user.permissions[section];

  const legacy = GRANULAR_LEGACY_PARENT[section];
  if (legacy && user?.permissions?.[legacy]) {
    return user.permissions[legacy];
  }
  if (section === "awbTracking" && user?.permissions?.shipments) {
    return user.permissions.shipments;
  }
  if (section === "pickupManagement" && user?.permissions?.pickup) {
    return user.permissions.pickup;
  }
  if (section === "teamManagement" && user?.permissions?.team) {
    return user.permissions.team;
  }
  if (section === "supportComplaints" && user?.permissions?.support) {
    return user.permissions.support;
  }
  if (LEGACY_TO_GRANULAR_CHILDREN[section]) {
    return user?.permissions?.[section];
  }
  return null;
};

const isLegacyAdminOnlyGroup = (section) => {
  const children = LEGACY_TO_GRANULAR_CHILDREN[section];
  if (!children?.length) return false;
  return children.every((child) => ADMIN_ONLY_SECTIONS.includes(child));
};

const ownerCanAccessSection = (user, section) => {
  if (user.role === "admin") return true;
  if (ADMIN_ONLY_SECTIONS.includes(section)) return false;
  if (Object.keys(LEGACY_TO_GRANULAR_CHILDREN).includes(section) && isLegacyAdminOnlyGroup(section)) {
    return false;
  }
  return true;
};

export const canAccess = (user, section, action = "read") => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;
  if (isCompanyOwner(user)) {
    return ownerCanAccessSection(user, section);
  }
  if (ADMIN_ONLY_SECTIONS.includes(section) && user.role !== "admin") {
    return false;
  }
  const entry = permissionEntryForSection(user, section);
  if (!entry) return false;
  if (action === "write") {
    return Boolean(entry.write) && Boolean(entry.read);
  }
  return Boolean(entry.read);
};

export const canManageTeam = (user) => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;
  if (isCompanyOwner(user)) return true;
  if (user.role === "admin" && user.permissionsManaged) {
    return canAccess(user, "teamManagement", "write");
  }
  return canAccess(user, "teamManagement", "write");
};

export const canViewPath = (user, pathname) => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;
  const section = getSectionForPath(pathname);
  if (!section) return false;
  return canAccess(user, section, "read");
};

export const canWritePath = (user, pathname) => {
  if (!user) return false;
  if (isUnrestrictedAdmin(user)) return true;
  const section = getSectionForPath(pathname);
  if (!section) return false;
  return canAccess(user, section, "write");
};

const buildCompanyPermissions = (read, write) =>
  COMPANY_SECTIONS.reduce((acc, key) => {
    acc[key] = { read, write };
    return acc;
  }, {});

const noAdminAccess = () =>
  ADMIN_ONLY_SECTIONS.reduce((acc, key) => {
    acc[key] = { read: false, write: false };
    return acc;
  }, {});

export const buildDefaultPermissions = (companyRole) => {
  if (companyRole === "owner") {
    return { ...buildCompanyPermissions(true, true), ...noAdminAccess() };
  }
  if (companyRole === "manager") {
    return {
      ...buildCompanyPermissions(true, false),
      dashboard: { read: true, write: true },
      uploadReport: { read: true, write: true },
      excelTemplate: { read: true, write: true },
      allOrders: { read: true, write: true },
      orderReport: { read: true, write: true },
      awbTracking: { read: true, write: true },
      productCatalog: { read: true, write: true },
      rateCalculator: { read: true, write: true },
      wallet: { read: true, write: true },
      pickupManagement: { read: true, write: true },
      reversePickup: { read: true, write: true },
      teamManagement: { read: true, write: true },
      ...noAdminAccess(),
    };
  }
  if (companyRole === "operator") {
    return {
      dashboard: { read: true, write: false },
      uploadReport: { read: true, write: true },
      excelTemplate: { read: true, write: true },
      allOrders: { read: true, write: true },
      orderReport: { read: true, write: true },
      awbTracking: { read: true, write: true },
      productCatalog: { read: true, write: true },
      rateCalculator: { read: true, write: true },
      wallet: { read: true, write: true },
      pickupManagement: { read: true, write: true },
      reversePickup: { read: true, write: true },
      teamManagement: { read: false, write: false },
      supportComplaints: { read: true, write: false },
      ...noAdminAccess(),
    };
  }
  return { ...buildCompanyPermissions(true, false), ...noAdminAccess() };
};

export const buildAdminDelegatedDefaultPermissions = () =>
  ALL_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: true, write: true };
    return acc;
  }, {});

export const buildEmptyTeamMemberPermissions = () =>
  ALL_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: false, write: false };
    return acc;
  }, {});

export const getTeamPermissionSections = (manager, targetCompanyID) => {
  const showAdmin = isAdminCompanyTeamContext(manager, targetCompanyID);
  const rows = [];
  TEAM_PERMISSION_GROUPS.forEach((group) => {
    if (group.adminOnly && !showAdmin) return;
    const keys = group.keys.filter(
      (key) => showAdmin || !ADMIN_ONLY_SECTIONS.includes(key)
    );
    if (!keys.length) return;
    rows.push({ type: "heading", label: group.heading });
    keys.forEach((key) => {
      const meta = GRANULAR_PERMISSION_SECTIONS[key];
      if (meta) rows.push({ type: "section", key, meta });
    });
  });
  return rows;
};