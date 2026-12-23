const express = require("express");
const multer = require("multer");
const {
  checkAuth,
  checkPermission,
} = require("../middlewares/auth.middleware");
const {
  getAdminCodSummary,
  getUserCodSummary,
} = require("../controllers/codRemittance/summary.controllers");
const {
  listAdminSettlements,
  listUserSettlements,
  exportAdminSettlements,
  exportUserSettlements,
} = require("../controllers/codRemittance/listSettlements.controllers");
const {
  previewCourierSettlementUpload,
  confirmCourierSettlementBatch,
  verifyCourierSettlementBank,
  downloadCourierSettlementTemplate,
  downloadCourierSettlementErrorReport,
  getCourierSettlementBatch,
} = require("../controllers/codRemittance/courierSettlement.controllers");
const {
  previewClientRemittance,
  recordClientRemittancePayment,
  listClientRemittanceHistory,
  exportClientRemittanceStatement,
} = require("../controllers/codRemittance/clientRemittance.controllers");
const {
  previewRazorpayxBulkPayout,
  initiateRazorpayxBulkPayout,
  refreshRazorpayxPayoutStatus,
} = require("../controllers/codRemittance/razorpayxPayout.controllers");
const {
  markCourierPaymentReceived,
  bulkUpdateSettlementStatus,
  markManualClientRemittance,
} = require("../controllers/codRemittance/manualSettlement.controllers");
const {
  getCompanyBankAccount,
  listCompanyBankAccountsUser,
  submitCompanyBankAccount,
  createCompanyBankAccount,
  updateCompanyBankAccount,
  activateCompanyBankAccount,
  deactivateCompanyBankAccount,
  deleteCompanyBankAccount,
  listBankAccountsAdmin,
  verifyCompanyBankAccount,
  getCompanyBankAccountForAdmin,
  initiateRazorpayXBankValidation,
  refreshRazorpayXBankValidation,
} = require("../controllers/codRemittance/bankAccount.controllers");
const { getAdminRazorpayXBalance } = require("../controllers/codRemittance/razorpayXBalance.controllers");
const { assertUserCodAccess } = require("../controllers/codRemittance/helpers");
const ClientRemittance = require("../models/clientRemittance.model");

const codRemittanceRouter = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

codRemittanceRouter.get(
  "/cod-remittance/admin/summary",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  getAdminCodSummary
);
codRemittanceRouter.get(
  "/cod-remittance/admin/settlements",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  listAdminSettlements
);
codRemittanceRouter.get(
  "/cod-remittance/admin/settlements/export",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  exportAdminSettlements
);
codRemittanceRouter.post(
  "/cod-remittance/admin/courier-settlement/preview",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  upload.single("file"),
  previewCourierSettlementUpload
);
codRemittanceRouter.get(
  "/cod-remittance/admin/courier-settlement/template",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  downloadCourierSettlementTemplate
);
codRemittanceRouter.get(
  "/cod-remittance/admin/courier-settlement/:batchId/error-export",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  downloadCourierSettlementErrorReport
);
codRemittanceRouter.get(
  "/cod-remittance/admin/courier-settlement/:batchId",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  getCourierSettlementBatch
);
codRemittanceRouter.post(
  "/cod-remittance/admin/courier-settlement/:batchId/confirm",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  confirmCourierSettlementBatch
);
codRemittanceRouter.post(
  "/cod-remittance/admin/courier-settlement/:batchId/verify-bank",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  verifyCourierSettlementBank
);
codRemittanceRouter.post(
  "/cod-remittance/admin/client-remittance/preview",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  previewClientRemittance
);
codRemittanceRouter.post(
  "/cod-remittance/admin/client-remittance/pay",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  upload.single("paymentProof"),
  recordClientRemittancePayment
);
codRemittanceRouter.post(
  "/cod-remittance/admin/client-remittance/razorpayx/preview",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  previewRazorpayxBulkPayout
);
codRemittanceRouter.post(
  "/cod-remittance/admin/client-remittance/razorpayx/pay",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  initiateRazorpayxBulkPayout
);
codRemittanceRouter.post(
  "/cod-remittance/admin/client-remittance/razorpayx/:remittanceId/refresh",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  refreshRazorpayxPayoutStatus
);
codRemittanceRouter.post(
  "/cod-remittance/admin/courier-settlement/manual",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  upload.single("paymentProof"),
  markCourierPaymentReceived
);
codRemittanceRouter.post(
  "/cod-remittance/admin/settlements/bulk-status",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  bulkUpdateSettlementStatus
);
codRemittanceRouter.post(
  "/cod-remittance/admin/settlements/manual-remit",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  markManualClientRemittance
);
codRemittanceRouter.get(
  "/cod-remittance/admin/client-remittance/history",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  listClientRemittanceHistory
);
codRemittanceRouter.get(
  "/cod-remittance/admin/bank-accounts",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  listBankAccountsAdmin
);
codRemittanceRouter.get(
  "/cod-remittance/admin/bank-accounts/:companyID",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  getCompanyBankAccountForAdmin
);
codRemittanceRouter.post(
  "/cod-remittance/admin/bank-accounts/:bankAccountId/verify",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  verifyCompanyBankAccount
);
codRemittanceRouter.post(
  "/cod-remittance/admin/bank-accounts/:bankAccountId/razorpayx/validate",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  initiateRazorpayXBankValidation
);
codRemittanceRouter.post(
  "/cod-remittance/admin/bank-accounts/:bankAccountId/razorpayx/refresh-validation",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  refreshRazorpayXBankValidation
);
codRemittanceRouter.get(
  "/cod-remittance/admin/razorpayx/balance",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  getAdminRazorpayXBalance
);

codRemittanceRouter.get(
  "/cod-remittance/summary",
  checkAuth,
  checkPermission("codRemittance", "read"),
  getUserCodSummary
);
codRemittanceRouter.get(
  "/cod-remittance/settlements",
  checkAuth,
  checkPermission("codRemittance", "read"),
  listUserSettlements
);
codRemittanceRouter.get(
  "/cod-remittance/settlements/export",
  checkAuth,
  checkPermission("codRemittance", "read"),
  exportUserSettlements
);
codRemittanceRouter.get(
  "/cod-remittance/bank-account",
  checkAuth,
  checkPermission("codRemittance", "read"),
  getCompanyBankAccount
);
codRemittanceRouter.get(
  "/cod-remittance/bank-accounts",
  checkAuth,
  checkPermission("codRemittance", "read"),
  listCompanyBankAccountsUser
);
codRemittanceRouter.post(
  "/cod-remittance/bank-account",
  checkAuth,
  checkPermission("codRemittance", "write"),
  submitCompanyBankAccount
);
codRemittanceRouter.post(
  "/cod-remittance/bank-accounts",
  checkAuth,
  checkPermission("codRemittance", "write"),
  createCompanyBankAccount
);
codRemittanceRouter.patch(
  "/cod-remittance/bank-accounts/:bankAccountId",
  checkAuth,
  checkPermission("codRemittance", "write"),
  updateCompanyBankAccount
);
codRemittanceRouter.post(
  "/cod-remittance/bank-accounts/:bankAccountId/set-active",
  checkAuth,
  checkPermission("codRemittance", "write"),
  activateCompanyBankAccount
);
codRemittanceRouter.post(
  "/cod-remittance/bank-accounts/:bankAccountId/deactivate",
  checkAuth,
  checkPermission("codRemittance", "write"),
  deactivateCompanyBankAccount
);
codRemittanceRouter.delete(
  "/cod-remittance/bank-accounts/:bankAccountId",
  checkAuth,
  checkPermission("codRemittance", "write"),
  deleteCompanyBankAccount
);
codRemittanceRouter.get(
  "/cod-remittance/client-remittance/history",
  checkAuth,
  checkPermission("codRemittance", "read"),
  async (req, res) => {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(50, parseInt(req.query.per_page, 10) || 20);
    const skip = (page - 1) * perPage;
    const filter = { companyID: req.user.companyID };
    const [total, data] = await Promise.all([
      ClientRemittance.countDocuments(filter),
      ClientRemittance.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
    ]);
    return res.json({
      success: true,
      data,
      pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) || 1 },
    });
  }
);
codRemittanceRouter.get(
  "/cod-remittance/statements/:remittanceId",
  checkAuth,
  checkPermission("codRemittance", "read"),
  exportClientRemittanceStatement
);
codRemittanceRouter.get(
  "/cod-remittance/admin/statements/:remittanceId",
  checkAuth,
  checkPermission("codRemittanceAdmin", "read"),
  exportClientRemittanceStatement
);

module.exports = codRemittanceRouter;