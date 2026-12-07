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
  getCourierSettlementBatch,
} = require("../controllers/codRemittance/courierSettlement.controllers");
const {
  previewClientRemittance,
  recordClientRemittancePayment,
  listClientRemittanceHistory,
  exportClientRemittanceStatement,
} = require("../controllers/codRemittance/clientRemittance.controllers");
const {
  getCompanyBankAccount,
  submitCompanyBankAccount,
  listBankAccountsAdmin,
  verifyCompanyBankAccount,
  getCompanyBankAccountForAdmin,
} = require("../controllers/codRemittance/bankAccount.controllers");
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
  "/cod-remittance/admin/bank-accounts/:companyID/verify",
  checkAuth,
  checkPermission("codRemittanceAdmin", "write"),
  verifyCompanyBankAccount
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
codRemittanceRouter.post(
  "/cod-remittance/bank-account",
  checkAuth,
  checkPermission("codRemittance", "write"),
  submitCompanyBankAccount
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