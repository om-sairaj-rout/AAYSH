const path = require("path");
const fs = require("fs");
const CodSettlement = require("../../models/codSettlement.model");
const { assertAdminCodAccess } = require("./helpers");
const { roundMoney } = require("../../services/codRemittance/syncCodSettlements");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const {
  BLOCKED_CLIENT_FOR_COURIER_EDIT,
} = require("../../services/codRemittance/manualCodRemittanceTransitions");
const {
  markSettlementManuallyRemitted,
} = require("../../services/codRemittance/manualClientRemittanceMark");

const ensureUploadDir = () => {
  const dir = path.join(__dirname, "../../uploads/cod-remittance");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
};

const assertCourierEditable = (settlements) => {
  const blocked = settlements.filter((s) =>
    BLOCKED_CLIENT_FOR_COURIER_EDIT.has(s.clientRemittanceStatus) || s.lockedForPayout
  );
  if (blocked.length) {
    const err = new Error(
      "Cannot edit courier settlement while client payout is processing or completed"
    );
    err.code = "CONFLICT";
    err.awbs = blocked.map((s) => s.awbNumber);
    throw err;
  }
};

const confirmCourierPaymentForSettlements = async ({
  settlements,
  userId,
  courierUtr = "",
  settlementDate = null,
  remarks = "",
  proofPath = "",
  receivedAmount = null,
}) => {
  const settledAt = settlementDate ? new Date(settlementDate) : new Date();
  let updated = 0;

  for (const settlement of settlements) {
    if (settlement.courierSettlementStatus === "verified") continue;
    if (settlement.courierSettlementStatus === "disputed") continue;

    const expected = roundMoney(settlement.codAmount);
    const receivedForOrder =
      receivedAmount != null && Number(receivedAmount) > 0
        ? roundMoney(receivedAmount)
        : expected;
    const usePerOrderAmount = settlements.length > 1 ? expected : receivedForOrder;
    const nextCourier =
      Math.abs(expected - usePerOrderAmount) > 0.02 ? "disputed" : "verified";

    const prevCourier = settlement.courierSettlementStatus;
    const prevClient = settlement.clientRemittanceStatus;

    settlement.courierSettlementStatus = nextCourier;
    if (nextCourier === "verified") {
      settlement.clientRemittanceStatus = "ready_for_payout";
    }
    await settlement.save();

    await logCodRemittanceAudit({
      action: "manual_courier_settlement",
      entityType: "CodSettlement",
      entityId: settlement._id,
      companyID: settlement.companyID,
      performedBy: userId,
      metadata: {
        awbNumber: settlement.awbNumber,
        previousCourierStatus: prevCourier,
        previousClientStatus: prevClient,
        nextCourierStatus: settlement.courierSettlementStatus,
        nextClientStatus: settlement.clientRemittanceStatus,
        receivedAmount: usePerOrderAmount,
        expectedAmount: expected,
        courierUtr: String(courierUtr || "").trim() || undefined,
        settlementDate: settledAt,
        remarks: String(remarks || "").trim() || undefined,
        proofPath: proofPath || undefined,
      },
    });
    updated += 1;
  }

  return updated;
};

const markCourierPaymentReceived = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { settlementIds, receivedAmount, settlementDate, courierUtr, remarks } = req.body;
    let ids = settlementIds;
    if (typeof ids === "string") {
      try {
        ids = JSON.parse(ids);
      } catch {
        ids = ids.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({ success: false, message: "Select at least one order" });
    }

    const settlements = await CodSettlement.find({ _id: { $in: ids } });
    if (settlements.length !== ids.length) {
      return res.status(400).json({ success: false, message: "Invalid selection" });
    }

    try {
      assertCourierEditable(settlements);
    } catch (error) {
      return res.status(409).json({
        success: false,
        message: error.message,
        awbs: error.awbs,
      });
    }

    let proofPath = "";
    if (req.file) {
      const dir = ensureUploadDir();
      const filename = `courier-proof-${Date.now()}${path.extname(req.file.originalname || ".bin")}`;
      fs.writeFileSync(path.join(dir, filename), req.file.buffer);
      proofPath = `/uploads/cod-remittance/${filename}`;
    }

    const amount =
      receivedAmount != null && String(receivedAmount).trim() !== ""
        ? roundMoney(receivedAmount)
        : null;

    const updated = await confirmCourierPaymentForSettlements({
      settlements,
      userId: req.user.id,
      courierUtr,
      settlementDate,
      remarks,
      proofPath,
      receivedAmount: amount,
    });

    return res.json({ success: true, updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const bulkUpdateSettlementStatus = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { settlementIds, action, remarks } = req.body;
    if (!Array.isArray(settlementIds) || !settlementIds.length) {
      return res.status(400).json({ success: false, message: "Select orders" });
    }
    const allowed = new Set([
      "confirm_courier_payment",
      "revert_to_courier_pending",
      "mark_disputed",
      "resolve_disputed_to_courier_pending",
    ]);
    if (!allowed.has(action)) {
      return res.status(400).json({ success: false, message: "Invalid manual action" });
    }

    const settlements = await CodSettlement.find({ _id: { $in: settlementIds } });

    if (action === "confirm_courier_payment") {
      try {
        assertCourierEditable(settlements);
      } catch (error) {
        return res.status(409).json({ success: false, message: error.message, awbs: error.awbs });
      }
      const eligible = settlements.filter(
        (s) => s.courierSettlementStatus === "courier_pending"
      );
      const updated = await confirmCourierPaymentForSettlements({
        settlements: eligible,
        userId: req.user.id,
        remarks,
      });
      return res.json({ success: true, updated, skipped: settlements.length - eligible.length });
    }

    try {
      assertCourierEditable(settlements);
    } catch (error) {
      return res.status(409).json({ success: false, message: error.message });
    }

    let updated = 0;
    for (const settlement of settlements) {
      const prev = settlement.courierSettlementStatus;
      if (action === "mark_disputed") {
        if (!["courier_pending", "verified"].includes(settlement.courierSettlementStatus)) {
          continue;
        }
        if (
          settlement.courierSettlementStatus === "verified" &&
          settlement.clientRemittanceStatus !== "ready_for_payout"
        ) {
          continue;
        }
        settlement.courierSettlementStatus = "disputed";
      } else if (action === "revert_to_courier_pending") {
        if (settlement.courierSettlementStatus !== "verified") continue;
        if (settlement.clientRemittanceStatus !== "ready_for_payout") continue;
        settlement.courierSettlementStatus = "courier_pending";
        settlement.clientRemittanceStatus = "pending_remittance";
      } else if (action === "resolve_disputed_to_courier_pending") {
        if (settlement.courierSettlementStatus !== "disputed") continue;
        settlement.courierSettlementStatus = "courier_pending";
        settlement.clientRemittanceStatus = "pending_remittance";
      }
      await settlement.save();
      updated += 1;
      await logCodRemittanceAudit({
        action: `manual_${action}`,
        entityType: "CodSettlement",
        entityId: settlement._id,
        companyID: settlement.companyID,
        performedBy: req.user.id,
        metadata: {
          awbNumber: settlement.awbNumber,
          previousCourierStatus: prev,
          nextCourierStatus: settlement.courierSettlementStatus,
          remarks: String(remarks || "").trim(),
        },
      });
    }

    return res.json({ success: true, updated });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const markManualClientRemittance = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const {
      settlementId,
      utrNumber,
      paymentDate,
      paymentMode,
      remarks,
      confirmCourierPaymentReceived,
      confirmClientPaymentCompletedManually,
    } = req.body;
    if (!settlementId) {
      return res.status(400).json({ success: false, message: "Settlement is required" });
    }
    if (!utrNumber || !String(utrNumber).trim()) {
      return res.status(400).json({ success: false, message: "Payment reference / UTR is required" });
    }

    const result = await markSettlementManuallyRemitted({
      settlementId,
      utrNumber: String(utrNumber).trim(),
      paymentDate,
      paymentMode,
      remarks,
      userId: req.user.id,
      confirmCourierPaymentReceived: confirmCourierPaymentReceived === true,
      confirmClientPaymentCompletedManually: confirmClientPaymentCompletedManually === true,
    });

    return res.json({
      success: true,
      remittanceId: result.remittance.remittanceId,
      settlementId: result.settlement._id,
    });
  } catch (error) {
    const status =
      error.code === "CONFLICT"
        ? 409
        : error.code === "VALIDATION"
          ? 400
          : error.code === "COURIER_NOT_VERIFIED"
            ? 400
            : error.code === "NOT_FOUND"
              ? 404
              : 500;
    return res.status(status).json({ success: false, message: error.message, code: error.code });
  }
};

module.exports = {
  markCourierPaymentReceived,
  bulkUpdateSettlementStatus,
  markManualClientRemittance,
};