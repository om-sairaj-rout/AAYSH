const { isRazorpayXEnabled, isRazorpayXConfigured } = require("../../config/razorpayXConfig");

/** Shipment states that must block client COD payout even if deliveredAt is stale on the settlement. */
const NON_DELIVERED_SHIPPING_STATUSES = new Set([
  "Pending",
  "Booked",
  "Shipped",
  "In Transit",
  "Out For Delivery",
  "Cancelled",
  "RTO",
  "Returned",
]);

const isExplicitlyNonDeliveredShippingStatus = (shippingStatus) => {
  const status = String(shippingStatus ?? "").trim();
  if (!status) return false;
  if (status === "Delivered") return false;
  if (NON_DELIVERED_SHIPPING_STATUSES.has(status)) return true;
  return true;
};

/**
 * Authoritative shipping status on the settlement should come from hydrateCodSettlementsWithLiveShipping.
 * deliveredAt fallback only when there is no shippingId (legacy rows) and status could not be loaded.
 */
const isDeliveredCodSettlement = (settlement) => {
  if (!settlement) return false;
  const status = String(settlement.shippingStatus ?? "").trim();
  if (status === "Delivered") return true;
  if (isExplicitlyNonDeliveredShippingStatus(status)) return false;
  if (settlement.shippingId) {
    return false;
  }
  return Boolean(settlement.deliveredAt);
};

const isSettlementEligibleForPayout = (
  settlement,
  {
    bankVerified = false,
    bankVerificationStatus = "missing",
    bankPayoutBlockReason = "",
  } = {}
) => {
  if (!settlement) {
    return { eligible: false, reason: "Settlement not found" };
  }
  if (!isDeliveredCodSettlement(settlement)) {
    const status = String(settlement.shippingStatus ?? "").trim();
    if (isExplicitlyNonDeliveredShippingStatus(status)) {
      return {
        eligible: false,
        reason: `Shipment is not delivered (current status: ${status}).`,
      };
    }
    return { eligible: false, reason: "Shipment is not delivered" };
  }
  if (settlement.courierSettlementStatus !== "verified") {
    return { eligible: false, reason: "Courier payment not confirmed." };
  }
  if (settlement.clientRemittanceStatus !== "ready_for_payout") {
    if (settlement.clientRemittanceStatus === "processing" || settlement.lockedForPayout) {
      return { eligible: false, reason: "Payout already initiated." };
    }
    if (settlement.clientRemittanceStatus === "remitted") {
      return { eligible: false, reason: "Already remitted" };
    }
    return { eligible: false, reason: "Not ready for payout" };
  }
  if (settlement.lockedForPayout) {
    return { eligible: false, reason: "Payout already initiated." };
  }
  if (!bankVerified) {
    if (bankPayoutBlockReason) {
      return { eligible: false, reason: bankPayoutBlockReason };
    }
    if (bankVerificationStatus === "missing") {
      return { eligible: false, reason: "Company bank account details missing." };
    }
    return { eligible: false, reason: "Company bank account not verified." };
  }
  if (!isRazorpayXEnabled() || !isRazorpayXConfigured()) {
    return { eligible: false, reason: "RazorpayX is not configured." };
  }
  return { eligible: true, reason: "" };
};

const groupSettlementsByCompany = (settlements) => {
  const map = new Map();
  for (const s of settlements) {
    const key = s.companyID;
    if (!map.has(key)) {
      map.set(key, {
        companyID: key,
        companyName: s.companyName || key,
        settlements: [],
        totalPayableAmount: 0,
      });
    }
    const bucket = map.get(key);
    bucket.settlements.push(s);
    bucket.totalPayableAmount += Number(s.codAmount || 0);
  }
  return [...map.values()];
};

module.exports = {
  NON_DELIVERED_SHIPPING_STATUSES,
  isExplicitlyNonDeliveredShippingStatus,
  isDeliveredCodSettlement,
  isSettlementEligibleForPayout,
  groupSettlementsByCompany,
};