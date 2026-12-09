const express = require("express");
const billingRouter = express.Router();
const upload = require("../middlewares/upload.middleware");
const { checkAuth, checkPermission } = require("../middlewares/auth.middleware");
const {
  previewBillingInvoice,
  previewBillingInvoiceFromExcel,
  exportBillingInvoicePdf,
  exportBillingInvoiceExcel,
  saveBillingInvoice,
  listBillingInvoiceHistory,
  exportSavedBillingInvoicePdf,
  exportSavedBillingInvoiceExcel,
  deleteSavedBillingInvoice,
  downloadBillingInvoiceUploadTemplate,
} = require("../controllers/billingControllers/billingInvoice.controllers");

billingRouter.post(
  "/billing/invoice/preview",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  previewBillingInvoice
);

billingRouter.post(
  "/billing/invoice/preview-excel",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  upload.single("file"),
  previewBillingInvoiceFromExcel
);

billingRouter.post(
  "/billing/invoice/export/pdf",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  exportBillingInvoicePdf
);

billingRouter.post(
  "/billing/invoice/export/excel",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  exportBillingInvoiceExcel
);

billingRouter.post(
  "/billing/invoice/save",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  saveBillingInvoice
);

billingRouter.get(
  "/billing/invoice/history",
  checkAuth,
  checkPermission("invoiceGeneration", "read"),
  listBillingInvoiceHistory
);

billingRouter.get(
  "/billing/invoice/history/:id/pdf",
  checkAuth,
  checkPermission("invoiceGeneration", "read"),
  exportSavedBillingInvoicePdf
);

billingRouter.get(
  "/billing/invoice/history/:id/excel",
  checkAuth,
  checkPermission("invoiceGeneration", "read"),
  exportSavedBillingInvoiceExcel
);

billingRouter.delete(
  "/billing/invoice/history/:id",
  checkAuth,
  checkPermission("invoiceGeneration", "write"),
  deleteSavedBillingInvoice
);

billingRouter.get(
  "/billing/invoice/upload-template",
  checkAuth,
  checkPermission("invoiceGeneration", "read"),
  downloadBillingInvoiceUploadTemplate
);

module.exports = billingRouter;
