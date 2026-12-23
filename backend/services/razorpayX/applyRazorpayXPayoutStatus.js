const CodSettlement = require("../../models/codSettlement.model");
const ClientRemittance = require("../../models/clientRemittance.model");
const { logCodRemittanceAudit } = require("../codRemittance/codRemittanceAudit");
const { shouldClearSettlementPayoutReference } = require("../codRemittance/settlementRemittanceSafety");

const mapProviderStatusToRemittance = (providerStatus = "") => {
  const s = String(providerStatus || "").toLowerCase();
  if (["processed", "completed", "success"].includes(s)) return "completed";
  if (["reversed", "reversed_completed"].includes(s)) return "reversed";
  if (["failed", "rejected", "cancelled", "canceled"].includes(s)) return "failed";
  return "processing";
};

const mapProviderStatusToSettlement = (remittanceStatus) => {
  if (remittanceStatus === "completed") {
    return { clientRemittanceStatus: "remitted", lockedForPayout: false };
  }
  if (remittanceStatus === "reversed") {
    return { clientRemittanceStatus: "reversed", lockedForPayout: false };
  }
  if (remittanceStatus === "failed") {
    return {
      clientRemittanceStatus: "ready_for_payout",
      lockedForPayout: false,
    };
  }
  return { clientRemittanceStatus: "processing", lockedForPayout: true };
};

const applyRazorpayXPayoutStatus = async ({
  remittance,
  providerStatus,
  utrNumber = "",
  failureReason = "",
  paymentDate = null,
  performedBy = null,
  source = "webhook",
  rawPayload = null,
}) => {
  if (!remittance) return { updated: false, reason: "missing_remittance" };

  const nextRemittanceStatus = mapProviderStatusToRemittance(providerStatus);
  const settlementPatch = mapProviderStatusToSettlement(nextRemittanceStatus);

  const remittanceUpdate = {
    status: nextRemittanceStatus,
    razorpayXStatus: String(providerStatus || ""),
    failureReason: failureReason ? String(failureReason).slice(0, 500) : remittance.failureReason,
  };
  if (utrNumber) remittanceUpdate.utrNumber = String(utrNumber).trim();
  if (paymentDate) remittanceUpdate.paymentDate = paymentDate;
  if (nextRemittanceStatus === "completed") {
    remittanceUpdate.completedAt = paymentDate || new Date();
  }
  if (rawPayload) remittanceUpdate.razorpayXWebhookPayload = rawPayload;

  const current = await ClientRemittance.findById(remittance._id).lean();
  if (!current) return { updated: false, reason: "not_found" };
  if (
    (current.status === "completed" || current.status === "reversed") &&
    nextRemittanceStatus === "processing"
  ) {
    return { updated: false, reason: "terminal_state" };
  }

  const updated = await ClientRemittance.findOneAndUpdate(
    { _id: remittance._id },
    { $set: remittanceUpdate },
    { new: true }
  );

  const settlementSet = {
    ...settlementPatch,
  };
  const settlementUpdate = { $set: settlementSet };
  const clearReference = shouldClearSettlementPayoutReference(
    nextRemittanceStatus,
    providerStatus
  );

  if (clearReference) {
    settlementUpdate.$unset = { clientRemittanceId: "" };
  } else {
    settlementSet.clientRemittanceId = remittance._id;
  }

  if (nextRemittanceStatus === "completed") {
    settlementSet.remittedAt = paymentDate || new Date();
    if (utrNumber) settlementSet.utrNumber = String(utrNumber).trim();
  }
  if (nextRemittanceStatus === "failed" || nextRemittanceStatus === "reversed") {
    settlementSet.remittedAt = null;
    settlementSet.utrNumber = "";
  }

  await CodSettlement.updateMany(
    { _id: { $in: remittance.codSettlementIds || [] } },
    settlementUpdate
  );

  await logCodRemittanceAudit({
    action: `razorpayx_payout_${nextRemittanceStatus}`,
    entityType: "ClientRemittance",
    entityId: remittance._id,
    companyID: remittance.companyID,
    performedBy,
    metadata: {
      remittanceId: remittance.remittanceId,
      providerStatus,
      source,
      failureReason: failureReason || undefined,
    },
  });

  return { updated: true, remittance: updated, status: nextRemittanceStatus };
};

module.exports = {
  mapProviderStatusToRemittance,
  applyRazorpayXPayoutStatus,
};