const mongoose = require("mongoose");
const CodSettlement = require("../../models/codSettlement.model");
const ClientRemittance = require("../../models/clientRemittance.model");
const { generateClientRemittanceId } = require("./codRemittanceIds");
const { roundMoney } = require("./syncCodSettlements");
const { logCodRemittanceAudit } = require("./codRemittanceAudit");

const CLIENT_BLOCKED_FOR_MANUAL_REMIT = new Set(["processing", "remitted", "reversed"]);
const {
  assertSettlementSafeForNewPayment,
} = require("./settlementRemittanceSafety");

const assertNoUnresolvedPayout = async (settlement, remittanceRecord, { session = null } = {}) => {
  if (!settlement) {
    const err = new Error("Settlement not found.");
    err.code = "NOT_FOUND";
    throw err;
  }
  if (settlement.lockedForPayout) {
    const err = new Error("A payout is already in progress for this settlement.");
    err.code = "CONFLICT";
    throw err;
  }
  if (CLIENT_BLOCKED_FOR_MANUAL_REMIT.has(settlement.clientRemittanceStatus)) {
    const err = new Error("Settlement is not eligible for manual remittance.");
    err.code = "CONFLICT";
    throw err;
  }
  await assertSettlementSafeForNewPayment(settlement, { session, remittanceRecord });
};

const assertSettlementEligibleForManualRemit = async (settlement, remittanceRecord, options) => {
  await assertNoUnresolvedPayout(settlement, remittanceRecord, options);
  if (settlement.courierSettlementStatus !== "verified") {
    const err = new Error("Courier payment must be confirmed before manual remittance.");
    err.code = "COURIER_NOT_VERIFIED";
    throw err;
  }
  if (settlement.clientRemittanceStatus !== "ready_for_payout") {
    const err = new Error("Settlement is not ready for payout.");
    err.code = "CONFLICT";
    throw err;
  }
};

const assertSettlementEligibleForCourierPendingManualRemit = async (
  settlement,
  remittanceRecord,
  options
) => {
  await assertNoUnresolvedPayout(settlement, remittanceRecord, options);
  if (settlement.courierSettlementStatus !== "courier_pending") {
    const err = new Error("Courier payment is not in a pending state for direct remittance.");
    err.code = "CONFLICT";
    throw err;
  }
  if (!["pending_remittance", "failed"].includes(settlement.clientRemittanceStatus)) {
    const err = new Error("Settlement is not eligible for direct remittance from courier pending.");
    err.code = "CONFLICT";
    throw err;
  }
};

const unlockSettlementAfterFailedRemit = async (settlementId) => {
  await CodSettlement.updateOne(
    { _id: settlementId, lockedForPayout: true },
    { $set: { lockedForPayout: false } }
  ).catch(() => {});
};

const createCompletedManualRemittance = async ({
  settlement,
  utrNumber,
  paymentDate,
  paymentMode,
  remarks,
  userId,
  session,
  remittanceNotePrefix = "Manual client remittance (outside RazorpayX).",
}) => {
  const paidAt = paymentDate ? new Date(paymentDate) : new Date();
  const remittanceId = await generateClientRemittanceId();
  const modeLabel = String(paymentMode || "bank_transfer").trim() || "bank_transfer";
  const note = String(remarks || "").trim();
  const remittanceRemarks = [remittanceNotePrefix, `Payment mode: ${modeLabel}.`, note]
    .filter(Boolean)
    .join(" ");

  const [remittance] = await ClientRemittance.create(
    [
      {
        remittanceId,
        companyID: settlement.companyID,
        companyName: settlement.companyName || "",
        codSettlementIds: [settlement._id],
        shipmentCount: 1,
        totalPayableAmount: roundMoney(settlement.codAmount),
        status: "completed",
        paymentMethod: "manual_bank_transfer",
        utrNumber: String(utrNumber).trim(),
        paymentDate: paidAt,
        remarks: remittanceRemarks,
        razorpayXStatus: "",
        completedAt: paidAt,
        createdBy: userId,
      },
    ],
    { session }
  );

  settlement.clientRemittanceStatus = "remitted";
  settlement.clientRemittanceId = remittance._id;
  settlement.remittedAt = paidAt;
  settlement.utrNumber = String(utrNumber).trim();
  settlement.lockedForPayout = false;

  return { remittance, paidAt, modeLabel };
};

const markSettlementManuallyRemitted = async ({
  settlementId,
  utrNumber,
  paymentDate,
  paymentMode,
  remarks,
  userId,
  confirmCourierPaymentReceived = false,
  confirmClientPaymentCompletedManually = false,
}) => {
  const fromCourierPending =
    confirmCourierPaymentReceived === true || confirmClientPaymentCompletedManually === true;

  if (fromCourierPending) {
    if (!confirmCourierPaymentReceived || !confirmClientPaymentCompletedManually) {
      throw Object.assign(
        new Error(
          "Courier payment received and manual client payment must both be explicitly confirmed."
        ),
        { code: "VALIDATION" }
      );
    }
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const lockFilter = fromCourierPending
      ? {
          _id: settlementId,
          courierSettlementStatus: "courier_pending",
          clientRemittanceStatus: { $in: ["pending_remittance", "failed"] },
          lockedForPayout: false,
        }
      : {
          _id: settlementId,
          courierSettlementStatus: "verified",
          clientRemittanceStatus: "ready_for_payout",
          lockedForPayout: false,
        };

    const locked = await CodSettlement.findOneAndUpdate(
      lockFilter,
      { $set: { lockedForPayout: true } },
      { new: true, session }
    );
    if (!locked) {
      throw Object.assign(new Error("Settlement is no longer eligible for manual remittance."), {
        code: "CONFLICT",
      });
    }

    let remittanceRecord = null;
    if (locked.clientRemittanceId) {
      remittanceRecord = await ClientRemittance.findById(locked.clientRemittanceId).session(session);
    }

    if (fromCourierPending) {
      await assertSettlementEligibleForCourierPendingManualRemit(locked, remittanceRecord, {
        session,
      });
    } else {
      await assertSettlementEligibleForManualRemit(locked, remittanceRecord, { session });
    }

    const prevCourier = locked.courierSettlementStatus;
    const prevClient = locked.clientRemittanceStatus;

    if (fromCourierPending) {
      locked.courierSettlementStatus = "verified";
    }

    const { remittance, paidAt, modeLabel } = await createCompletedManualRemittance({
      settlement: locked,
      utrNumber,
      paymentDate,
      paymentMode,
      remarks,
      userId,
      session,
    });

    await locked.save({ session });

    if (fromCourierPending) {
      await logCodRemittanceAudit({
        action: "manual_courier_settlement",
        entityType: "CodSettlement",
        entityId: locked._id,
        companyID: locked.companyID,
        performedBy: userId,
        metadata: {
          awbNumber: locked.awbNumber,
          previousCourierStatus: prevCourier,
          previousClientStatus: prevClient,
          nextCourierStatus: locked.courierSettlementStatus,
          nextClientStatus: locked.clientRemittanceStatus,
          confirmCourierPaymentReceived: true,
          confirmClientPaymentCompletedManually: true,
          bundledDirectManualRemittance: true,
          clientPaymentUtr: remittance.utrNumber,
        },
      });
    }

    await logCodRemittanceAudit({
      action: "manual_client_remittance",
      entityType: "CodSettlement",
      entityId: locked._id,
      companyID: locked.companyID,
      performedBy: userId,
      metadata: {
        awbNumber: locked.awbNumber,
        externalOrderId: locked.externalOrderId,
        remittanceId: remittance.remittanceId,
        utrNumber: remittance.utrNumber,
        paymentMode: modeLabel,
        paymentDate: paidAt,
        amount: locked.codAmount,
        ...(fromCourierPending
          ? {
              confirmCourierPaymentReceived: true,
              confirmClientPaymentCompletedManually: true,
              fromCourierPending: true,
            }
          : {}),
      },
    });

    await session.commitTransaction();
    return { settlement: locked, remittance };
  } catch (error) {
    await session.abortTransaction();
    await unlockSettlementAfterFailedRemit(settlementId);
    throw error;
  } finally {
    session.endSession();
  }
};

module.exports = {
  markSettlementManuallyRemitted,
  assertSettlementEligibleForManualRemit,
  assertSettlementEligibleForCourierPendingManualRemit,
};