const {
  resolveCodRemittanceDisplayStatus,
} = require("./codRemittanceDisplayStatus");

const BLOCKED_CLIENT_FOR_COURIER_EDIT = new Set([
  "processing",
  "remitted",
  "reversed",
]);

const RAZORPAY_CONTROLLED_DISPLAY = new Set([
  "processing",
  "remitted",
  "failed",
  "reversed",
]);

const isUnlockedReadyForPayout = (settlement) =>
  settlement.courierSettlementStatus === "verified" &&
  settlement.clientRemittanceStatus === "ready_for_payout" &&
  !settlement.lockedForPayout;

const canOfferManualRemittedOption = (settlement, remittanceRecordStatus = null) => {
  if (
    BLOCKED_CLIENT_FOR_COURIER_EDIT.has(settlement.clientRemittanceStatus) ||
    settlement.lockedForPayout
  ) {
    return false;
  }
  if (remittanceRecordStatus === "processing") return false;
  if (
    remittanceRecordStatus === "completed" &&
    settlement.clientRemittanceStatus === "remitted"
  ) {
    return false;
  }
  if (settlement.courierSettlementStatus === "courier_pending") {
    return ["pending_remittance", "failed"].includes(settlement.clientRemittanceStatus);
  }
  if (isUnlockedReadyForPayout(settlement)) return true;
  return false;
};

const getManualTransitionOptions = (settlement, remittanceRecordStatus = null) => {
  const display = resolveCodRemittanceDisplayStatus({
    courierSettlementStatus: settlement.courierSettlementStatus,
    clientRemittanceStatus: settlement.clientRemittanceStatus,
    lockedForPayout: settlement.lockedForPayout,
    clientRemittanceRecordStatus: remittanceRecordStatus,
  });

  if (RAZORPAY_CONTROLLED_DISPLAY.has(display) && !isUnlockedReadyForPayout(settlement)) {
    return [];
  }

  const payoutStarted =
    BLOCKED_CLIENT_FOR_COURIER_EDIT.has(settlement.clientRemittanceStatus) ||
    settlement.lockedForPayout;

  const options = [];
  if (display === "courier_pending" && !payoutStarted) {
    options.push({ action: "confirm_courier_payment", label: "Ready for Payout" });
    if (canOfferManualRemittedOption(settlement, remittanceRecordStatus)) {
      options.push({ action: "mark_manual_remitted", label: "Remitted" });
    }
    options.push({ action: "mark_disputed", label: "Mark Disputed" });
  } else if (display === "ready_for_payout" && !payoutStarted) {
    if (canOfferManualRemittedOption(settlement, remittanceRecordStatus)) {
      options.push({ action: "mark_manual_remitted", label: "Remitted" });
    }
    options.push(
      { action: "revert_to_courier_pending", label: "Courier Pending" },
      { action: "mark_disputed", label: "Mark Disputed" }
    );
  } else if (display === "disputed" && !payoutStarted) {
    options.push({
      action: "resolve_disputed_to_courier_pending",
      label: "Resolve Dispute",
    });
  }
  return options;
};

module.exports = {
  BLOCKED_CLIENT_FOR_COURIER_EDIT,
  getManualTransitionOptions,
};