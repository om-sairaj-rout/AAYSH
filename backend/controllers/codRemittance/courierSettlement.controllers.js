const CodSettlement = require("../../models/codSettlement.model");
const CourierRemittance = require("../../models/courierRemittance.model");
const { parseDelhiveryCodExcelBuffer } = require("../../services/codRemittance/parseDelhiveryCodExcel");
const { generateCourierBatchRef } = require("../../services/codRemittance/codRemittanceIds");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const { syncDeliveredCodSettlements, roundMoney } = require("../../services/codRemittance/syncCodSettlements");
const { assertAdminCodAccess } = require("./helpers");
const {
  buildCodRemittanceCourierTemplateBuffer,
  buildCourierSettlementErrorReportBuffer,
} = require("../../services/codRemittance/codRemittanceCourierTemplate");

const AMOUNT_TOLERANCE = 0.02;

const CLIENT_BLOCKED = new Set(["processing", "remitted", "reversed"]);

const matchExcelRows = async (parsedRows) => {
  const awbSeen = new Map();
  const items = [];
  const stats = {
    matched: 0,
    unmatched: 0,
    duplicate: 0,
    amount_mismatch: 0,
    already_confirmed: 0,
    client_payout_locked: 0,
    ineligible: 0,
    total_rows: parsedRows.length,
  };
  let totalMatchedAmount = 0;

  for (const row of parsedRows) {
    if (row.awbParseError) {
      items.push({
        awbNumber: row.externalOrderId ? `Row ${row.rowNumber}` : "—",
        codAmount: row.codAmount,
        matchType: "unmatched",
        message: row.awbParseError,
      });
      stats.unmatched += 1;
      continue;
    }

    const awbKey = row.awbNumber.toUpperCase();
    if (awbSeen.has(awbKey)) {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "duplicate",
        codSettlementId: null,
        message: `Duplicate AWB in file (row ${row.rowNumber})`,
      });
      stats.duplicate += 1;
      continue;
    }
    awbSeen.set(awbKey, true);

    if (row.codAmount == null) {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: 0,
        matchType: "unmatched",
        message: "Invalid or missing COD amount in file",
      });
      stats.unmatched += 1;
      continue;
    }

    const settlement = await CodSettlement.findOne({
      awbNumber: row.awbNumber,
    }).lean();

    if (!settlement) {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "unmatched",
        message: "No delivered COD settlement found for AWB",
      });
      stats.unmatched += 1;
      continue;
    }

    if (String(settlement.shippingStatus || "") !== "Delivered") {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "ineligible",
        codSettlementId: settlement._id,
        message: `Shipment status is ${settlement.shippingStatus || "unknown"}, not Delivered`,
      });
      stats.ineligible += 1;
      continue;
    }

    if (
      CLIENT_BLOCKED.has(settlement.clientRemittanceStatus) ||
      settlement.lockedForPayout
    ) {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "client_payout_locked",
        codSettlementId: settlement._id,
        message: "Client payout already initiated or completed — not overwritten",
      });
      stats.client_payout_locked += 1;
      continue;
    }

    if (settlement.courierSettlementStatus === "verified") {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "already_confirmed",
        codSettlementId: settlement._id,
        message: "Courier payment already confirmed for this AWB",
      });
      stats.already_confirmed += 1;
      continue;
    }

    const diff = Math.abs(roundMoney(settlement.codAmount) - roundMoney(row.codAmount));
    if (diff > AMOUNT_TOLERANCE) {
      items.push({
        awbNumber: row.awbNumber,
        codAmount: row.codAmount,
        matchType: "amount_mismatch",
        codSettlementId: settlement._id,
        message: `System COD ₹${settlement.codAmount} vs file ₹${row.codAmount}`,
      });
      stats.amount_mismatch += 1;
      continue;
    }

    items.push({
      awbNumber: row.awbNumber,
      codAmount: row.codAmount,
      externalOrderId: row.externalOrderId || settlement.externalOrderId,
      matchType: "matched",
      codSettlementId: settlement._id,
      message: "Matched",
    });
    stats.matched += 1;
    totalMatchedAmount += roundMoney(row.codAmount);
  }

  return { items, stats, totalMatchedAmount: roundMoney(totalMatchedAmount) };
};

const previewCourierSettlementUpload = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    if (!req.file?.buffer) {
      return res.status(400).json({ success: false, message: "Excel file required" });
    }

    await syncDeliveredCodSettlements();

    const { rows, error, skippedSamples } = parseDelhiveryCodExcelBuffer(req.file.buffer);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }
    if (!rows.length) {
      return res.status(400).json({
        success: false,
        message:
          skippedSamples > 0
            ? "No uploadable rows found (sample rows were skipped). Remove sample data and add real AWBs."
            : "No data rows found",
      });
    }

    const batchRef = await generateCourierBatchRef();
    const { items, stats, totalMatchedAmount } = await matchExcelRows(rows);

    const batch = await CourierRemittance.create({
      batchRef,
      uploadedFileName: req.file.originalname || "upload.xlsx",
      uploadedBy: req.user.id,
      items,
      stats,
      totalMatchedAmount,
      status: "draft",
    });

    await logCodRemittanceAudit({
      action: "courier_settlement_preview",
      entityType: "CourierRemittance",
      entityId: batch._id,
      performedBy: req.user.id,
      metadata: { batchRef, stats },
    });

    return res.status(201).json({
      success: true,
      batch: {
        _id: batch._id,
        batchRef: batch.batchRef,
        uploadedFileName: batch.uploadedFileName,
        items: batch.items,
        stats: batch.stats,
        totalMatchedAmount: batch.totalMatchedAmount,
        status: batch.status,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const confirmCourierSettlementBatch = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const batch = await CourierRemittance.findById(req.params.batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: "Batch not found" });
    }
    if (batch.status !== "draft") {
      return res.status(400).json({ success: false, message: "Batch already confirmed" });
    }

    const matched = batch.items.filter((i) => i.matchType === "matched");
    if (!matched.length) {
      return res.status(400).json({
        success: false,
        message: "No matched records to confirm",
      });
    }

    for (const item of matched) {
      await CodSettlement.updateOne(
        { _id: item.codSettlementId },
        {
          $set: {
            courierRemittanceId: batch._id,
            courierSettlementStatus: "courier_pending",
          },
        }
      );
    }

    batch.status = "confirmed";
    batch.confirmedAt = new Date();
    await batch.save();

    await logCodRemittanceAudit({
      action: "courier_settlement_confirmed",
      entityType: "CourierRemittance",
      entityId: batch._id,
      performedBy: req.user.id,
      metadata: { matchedCount: matched.length },
    });

    return res.json({ success: true, batch });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const verifyCourierSettlementBank = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { bankReceiptVerified, bankReceiptRemarks } = req.body;
    if (!bankReceiptVerified) {
      return res.status(400).json({
        success: false,
        message: "Bank receipt verification is required",
      });
    }

    const batch = await CourierRemittance.findById(req.params.batchId);
    if (!batch) {
      return res.status(404).json({ success: false, message: "Batch not found" });
    }
    if (batch.status !== "confirmed") {
      return res.status(400).json({
        success: false,
        message: "Confirm the batch before bank verification",
      });
    }

    const matchedIds = batch.items
      .filter((i) => i.matchType === "matched" && i.codSettlementId)
      .map((i) => i.codSettlementId);

    await CodSettlement.updateMany(
      { _id: { $in: matchedIds }, courierSettlementStatus: "courier_pending" },
      {
        $set: {
          courierSettlementStatus: "verified",
          clientRemittanceStatus: "ready_for_payout",
        },
      }
    );

    batch.status = "verified";
    batch.bankReceiptVerified = true;
    batch.bankReceiptRemarks = String(bankReceiptRemarks || "").trim();
    batch.verifiedBy = req.user.id;
    batch.verifiedAt = new Date();
    await batch.save();

    await logCodRemittanceAudit({
      action: "courier_settlement_bank_verified",
      entityType: "CourierRemittance",
      entityId: batch._id,
      performedBy: req.user.id,
      metadata: { matchedCount: matchedIds.length },
    });

    return res.json({ success: true, batch });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const downloadCourierSettlementTemplate = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const buffer = buildCodRemittanceCourierTemplateBuffer();
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="COD_Remittance_Template.xlsx"'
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

const downloadCourierSettlementErrorReport = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const batch = await CourierRemittance.findById(req.params.batchId).lean();
    if (!batch) {
      return res.status(404).json({ success: false, message: "Batch not found" });
    }
    const buffer = buildCourierSettlementErrorReportBuffer(batch.items || []);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="COD_Settlement_Errors_${batch.batchRef || "batch"}.xlsx"`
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

const getCourierSettlementBatch = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const batch = await CourierRemittance.findById(req.params.batchId).lean();
    if (!batch) {
      return res.status(404).json({ success: false, message: "Batch not found" });
    }
    return res.json({ success: true, batch });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  previewCourierSettlementUpload,
  confirmCourierSettlementBatch,
  verifyCourierSettlementBank,
  downloadCourierSettlementTemplate,
  downloadCourierSettlementErrorReport,
  getCourierSettlementBatch,
};