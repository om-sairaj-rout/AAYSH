const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const CodSettlement = require("../../models/codSettlement.model");
const ClientRemittance = require("../../models/clientRemittance.model");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const { generateClientRemittanceId } = require("../../services/codRemittance/codRemittanceIds");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const { maskAccountNumber } = require("../../services/codRemittance/bankAccountMask");
const { loadActivePayoutBank } = require("../../services/codRemittance/companyBankAccounts");
const { isBankEligibleForCodPayout } = require("../../services/codRemittance/bankAccountPayoutEligibility");
const { settlementsToWorkbook } = require("../../services/codRemittance/exportCodRemittanceExcel");
const PDFDocument = require("pdfkit");
const { assertAdminCodAccess } = require("./helpers");
const { roundMoney } = require("../../services/codRemittance/syncCodSettlements");

const ensureUploadDir = () => {
  const dir = path.join(__dirname, "../../uploads/cod-remittance");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
};

const previewClientRemittance = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { settlementIds } = req.body;
    if (!Array.isArray(settlementIds) || !settlementIds.length) {
      return res.status(400).json({ success: false, message: "Select at least one order" });
    }

    const ids = settlementIds.map((id) => String(id));
    const settlements = await CodSettlement.find({ _id: { $in: ids } }).lean();
    if (settlements.length !== ids.length) {
      return res.status(400).json({ success: false, message: "Invalid settlement selection" });
    }

    const companyIDs = [...new Set(settlements.map((s) => s.companyID))];
    if (companyIDs.length !== 1) {
      return res.status(400).json({
        success: false,
        message: "Select orders from a single company only",
      });
    }

    const ineligible = settlements.filter(
      (s) =>
        s.courierSettlementStatus !== "verified" ||
        s.clientRemittanceStatus !== "ready_for_payout" ||
        s.lockedForPayout
    );
    if (ineligible.length) {
      return res.status(400).json({
        success: false,
        message: "One or more orders are not eligible for payout",
        ineligible: ineligible.map((s) => s.awbNumber),
      });
    }

    const companyID = companyIDs[0];
    const bank = await loadActivePayoutBank(companyID).lean();
    if (!bank || !isBankEligibleForCodPayout(bank)) {
      return res.status(400).json({
        success: false,
        message: "Active verified bank account not found for this company",
      });
    }

    const totalPayableAmount = roundMoney(
      settlements.reduce((sum, s) => sum + Number(s.codAmount || 0), 0)
    );

    return res.json({
      success: true,
      preview: {
        companyID,
        companyName: settlements[0].companyName,
        shipmentCount: settlements.length,
        totalPayableAmount,
        settlements,
        bank: {
          accountHolderName: bank.accountHolderName,
          bankName: bank.bankName,
          accountNumberMasked: maskAccountNumber(bank.accountNumber),
          ifscCode: bank.ifscCode,
          accountType: bank.accountType,
          verificationStatus: bank.verificationStatus,
        },
        razorpayXReady:
          require("../../config/razorpayXConfig").isRazorpayXEnabled() &&
          require("../../config/razorpayXConfig").isRazorpayXConfigured(),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const { isRazorpayXEnabled } = require("../../config/razorpayXConfig");

const recordClientRemittancePayment = async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      await session.abortTransaction();
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    if (isRazorpayXEnabled()) {
      await session.abortTransaction();
      return res.status(400).json({
        success: false,
        message:
          "Manual client payout recording is disabled while RazorpayX payouts are enabled. Use Pay / Bulk Pay.",
      });
    }

    const { settlementIds, paymentMethod, utrNumber, paymentDate, remarks } = req.body;
    let ids = settlementIds;
    if (typeof ids === "string") {
      try {
        ids = JSON.parse(ids);
      } catch {
        ids = ids.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    if (!Array.isArray(ids) || !ids.length) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: "Select at least one order" });
    }
    if (!utrNumber || !String(utrNumber).trim()) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: "UTR number is required" });
    }

    const settlements = await CodSettlement.find({
      _id: { $in: ids },
      courierSettlementStatus: "verified",
      clientRemittanceStatus: "ready_for_payout",
      lockedForPayout: false,
    }).session(session);

    if (settlements.length !== ids.length) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: "Selection changed or payout already in progress. Refresh and retry.",
      });
    }

    const companyIDs = [...new Set(settlements.map((s) => s.companyID))];
    if (companyIDs.length !== 1) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: "Single company batch only" });
    }

    const companyID = companyIDs[0];
    const bank = await loadActivePayoutBank(companyID).session(session);
    if (!bank || !isBankEligibleForCodPayout(bank)) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: "Active verified bank details required" });
    }

    const lockResult = await CodSettlement.updateMany(
      {
        _id: { $in: ids },
        clientRemittanceStatus: "ready_for_payout",
        lockedForPayout: false,
      },
      { $set: { lockedForPayout: true, clientRemittanceStatus: "processing" } }
    ).session(session);

    if (lockResult.modifiedCount !== ids.length) {
      await session.abortTransaction();
      return res.status(409).json({
        success: false,
        message: "Concurrent payout detected. Refresh and retry.",
      });
    }

    const totalPayableAmount = roundMoney(
      settlements.reduce((sum, s) => sum + Number(s.codAmount || 0), 0)
    );
    const remittanceId = await generateClientRemittanceId();

    let paymentProofPath = "";
    if (req.file) {
      const dir = ensureUploadDir();
      const filename = `${remittanceId}-${Date.now()}${path.extname(req.file.originalname || ".bin")}`;
      const fullPath = path.join(dir, filename);
      fs.writeFileSync(fullPath, req.file.buffer);
      paymentProofPath = `/uploads/cod-remittance/${filename}`;
    }

    const paidAt = paymentDate ? new Date(paymentDate) : new Date();

    const [remittance] = await ClientRemittance.create(
      [
        {
          remittanceId,
          companyID,
          companyName: settlements[0].companyName || "",
          codSettlementIds: ids,
          shipmentCount: settlements.length,
          totalPayableAmount,
          status: "completed",
          paymentMethod: paymentMethod === "razorpayx_payout" ? "razorpayx_payout" : "manual_bank_transfer",
          utrNumber: String(utrNumber).trim(),
          paymentDate: paidAt,
          paymentProofPath,
          remarks: String(remarks || "").trim(),
          companyBankAccountId: bank._id,
          beneficiarySnapshot: {
            companyBankAccountId: String(bank._id),
            accountHolderName: bank.accountHolderName,
            bankName: bank.bankName,
            accountNumberMasked: maskAccountNumber(bank.accountNumber),
            ifscCode: bank.ifscCode,
            accountType: bank.accountType,
          },
          createdBy: req.user.id,
          verifiedBy: req.user.id,
          completedAt: paidAt,
          razorpayXStatus: "",
          razorpayXPayoutId: "",
        },
      ],
      { session }
    );

    await CodSettlement.updateMany(
      { _id: { $in: ids } },
      {
        $set: {
          clientRemittanceStatus: "remitted",
          clientRemittanceId: remittance._id,
          remittedAt: paidAt,
          utrNumber: String(utrNumber).trim(),
          lockedForPayout: false,
        },
      }
    ).session(session);

    await session.commitTransaction();

    await logCodRemittanceAudit({
      action: "client_remittance_completed",
      entityType: "ClientRemittance",
      entityId: remittance._id,
      companyID,
      performedBy: req.user.id,
      metadata: { remittanceId, totalPayableAmount, shipmentCount: ids.length },
    });

    return res.status(201).json({ success: true, remittance });
  } catch (error) {
    await session.abortTransaction();
    return res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

const listClientRemittanceHistory = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const filter = {};
    if (req.query.companyId && req.query.companyId !== "ALL") {
      filter.companyID = req.query.companyId;
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const perPage = Math.min(50, parseInt(req.query.per_page, 10) || 20);
    const skip = (page - 1) * perPage;
    const [total, rows] = await Promise.all([
      ClientRemittance.countDocuments(filter),
      ClientRemittance.find(filter).sort({ createdAt: -1 }).skip(skip).limit(perPage).lean(),
    ]);
    return res.json({
      success: true,
      data: rows,
      pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) || 1 },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const exportClientRemittanceStatement = async (req, res) => {
  try {
    const { assertUserCodAccess } = require("./helpers");
    const isAdmin = assertAdminCodAccess(req.user, "read");
    if (!isAdmin && !assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const remittance = await ClientRemittance.findOne({
      remittanceId: req.params.remittanceId,
    }).lean();
    if (!remittance) {
      return res.status(404).json({ success: false, message: "Remittance not found" });
    }
    if (!isAdmin && remittance.companyID !== req.user.companyID) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const settlements = await CodSettlement.find({
      _id: { $in: remittance.codSettlementIds },
    }).lean();
    const rows = settlements.map((s) => ({
      ...s,
      remittanceId: remittance.remittanceId,
      utrNumber: remittance.utrNumber,
      remittedAt: remittance.completedAt,
    }));

    if (req.query.format === "pdf") {
      const doc = new PDFDocument({ margin: 40, size: "A4" });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${remittance.remittanceId}.pdf"`
      );
      doc.pipe(res);
      doc.fontSize(16).text("COD Remittance Statement", { underline: true });
      doc.moveDown();
      doc.fontSize(11).text(`Remittance ID: ${remittance.remittanceId}`);
      doc.text(`Company: ${remittance.companyName} (${remittance.companyID})`);
      doc.text(`UTR: ${remittance.utrNumber}`);
      doc.text(`Payment date: ${remittance.paymentDate || remittance.completedAt}`);
      doc.text(`Total: ₹${remittance.totalPayableAmount}`);
      doc.moveDown();
      settlements.forEach((s) => {
        doc.text(
          `${s.externalOrderId} | ${s.awbNumber} | ₹${s.codAmount} | ${s.deliveredAt || ""}`
        );
      });
      doc.end();
      return;
    }

    const buffer = settlementsToWorkbook(rows, { sheetName: remittance.remittanceId });
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${remittance.remittanceId}.xlsx"`
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    return res.send(buffer);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  previewClientRemittance,
  recordClientRemittancePayment,
  listClientRemittanceHistory,
  exportClientRemittanceStatement,
};