const GRANULAR_PERMISSION_SECTIONS = {
  dashboard: { label: "Dashboard", paths: ["/dashboard"] },
  allOrders: {
    label: "All Orders",
    paths: ["/reports/all-orders", "/select-courier", "/awb"],
  },
  orderReport: { label: "Order Report", paths: ["/reports/orders"] },
  awbTracking: { label: "AWB Tracking", paths: ["/orders/awb-tracking"] },
  productCatalog: { label: "Product Catalog", paths: ["/catalog/products"] },
  rateCalculator: { label: "Rate Calculator", paths: ["/rate-calculator"] },
  wallet: { label: "Wallet", paths: ["/wallet"] },
  uploadReport: { label: "Upload Report", paths: ["/upload/order-reports"] },
  excelTemplate: { label: "Excel Template", paths: ["/upload/template"] },
  awbManagement: { label: "AWB Management", paths: ["/update/AWB"] },
  delhiveryAwbPool: {
    label: "Delhivery AWB Pool",
    paths: ["/update/delhivery-awb"],
  },
  serviceabilityManagement: {
    label: "Serviceability Management",
    paths: ["/update/serviceability"],
  },
  pincodeZoneManagement: {
    label: "Pincode Zone Management",
    paths: ["/update/pincode-zones"],
  },
  courierPriorityManagement: {
    label: "Courier Priority Management",
    paths: ["/update/courier-priority"],
  },
  rateManagement: { label: "Rate Management", paths: ["/update/rates"] },
  invoiceGeneration: {
    label: "Invoice Generation",
    paths: ["/update/invoice-generation"],
  },
  orderUpdateManagement: {
    label: "Order Update Management",
    paths: ["/update/order-updates"],
  },
  updateStatus: { label: "Update Status", paths: ["/update/status"] },
  pickupManagement: { label: "Pickup Management", paths: ["/pickup"] },
  reversePickup: { label: "Reverse Pickup", paths: ["/pickup/reverse"] },
  supportComplaints: { label: "Support & Complaints", paths: ["/contact"] },
  ticketManagement: { label: "Ticket Management", paths: ["/admin/tickets"] },
  registrationOverview: {
    label: "Registration Overview",
    paths: ["/user/registrations", "/user/companies"],
  },
  createUserAccount: {
    label: "Create User Account",
    paths: ["/user/create-account"],
  },
  editUserProfile: { label: "Edit User Profile", paths: ["/user/edit-account"] },
  removeUserAccount: {
    label: "Remove User Account",
    paths: ["/user/remove-account"],
  },
  teamManagement: { label: "Team Management", paths: ["/company/team"] },
  codRemittance: { label: "COD Remittance", paths: ["/cod-remittance"] },
  codRemittanceAdmin: {
    label: "COD Remittance",
    paths: ["/update/cod-remittance"],
  },
};

const ADMIN_ONLY_GRANULAR_KEYS = [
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

const ALL_SECTION_KEYS = Object.keys(GRANULAR_PERMISSION_SECTIONS);

const COMPANY_SECTION_KEYS = ALL_SECTION_KEYS.filter(
  (key) => !ADMIN_ONLY_GRANULAR_KEYS.includes(key)
);

/** Sections whose pages load GET /api/companies/selector (keep in sync with frontend getCompanySelector callers). */
const COMPANY_SELECTOR_READ_SECTIONS = [
  "wallet",
  "rateManagement",
  "invoiceGeneration",
  "orderUpdateManagement",
  "allOrders",
  "orderReport",
  "productCatalog",
  "codRemittanceAdmin",
  "ticketManagement",
  "reversePickup",
  "rateCalculator",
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

const GRANULAR_LEGACY_PARENT = ALL_SECTION_KEYS.reduce((acc, key) => {
  Object.entries(LEGACY_TO_GRANULAR_CHILDREN).forEach(([legacy, children]) => {
    if (children.includes(key)) acc[key] = legacy;
  });
  return acc;
}, {});

const LEGACY_SECTION_KEYS = Object.keys(LEGACY_TO_GRANULAR_CHILDREN);

const companyFullAccess = () =>
  COMPANY_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: true, write: true };
    return acc;
  }, {});

const companyReadOnlyAccess = () =>
  COMPANY_SECTION_KEYS.reduce((acc, key) => {
    acc[key] = { read: true, write: false };
    return acc;
  }, {});

const noAdminAccess = () =>
  ADMIN_ONLY_GRANULAR_KEYS.reduce((acc, key) => {
    acc[key] = { read: false, write: false };
    return acc;
  }, {});

const DEFAULT_PERMISSIONS_BY_COMPANY_ROLE = {
  owner: { ...companyFullAccess(), ...noAdminAccess() },
  manager: {
    ...companyReadOnlyAccess(),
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
  },
  operator: {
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
  },
  viewer: { ...companyReadOnlyAccess(), ...noAdminAccess() },
};

const COMPANY_ROLES = ["owner", "manager", "operator", "viewer"];

const PERMISSION_SECTIONS = GRANULAR_PERMISSION_SECTIONS;
const ADMIN_ONLY_SECTION_KEYS = ADMIN_ONLY_GRANULAR_KEYS;

module.exports = {
  GRANULAR_PERMISSION_SECTIONS,
  PERMISSION_SECTIONS,
  ALL_SECTION_KEYS,
  ADMIN_ONLY_SECTION_KEYS,
  ADMIN_ONLY_GRANULAR_KEYS,
  COMPANY_SECTION_KEYS,
  COMPANY_SELECTOR_READ_SECTIONS,
  LEGACY_TO_GRANULAR_CHILDREN,
  GRANULAR_LEGACY_PARENT,
  LEGACY_SECTION_KEYS,
  DEFAULT_PERMISSIONS_BY_COMPANY_ROLE,
  COMPANY_ROLES,
};