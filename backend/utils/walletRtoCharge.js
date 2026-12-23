const WalletTransaction = require("../models/walletTransaction.model");
const {
  applyWalletMutation,
  isWalletEnabledForCompany,
  normalizeCompanyID,
  round2,
} = require("./walletService");
const Shipping = require("../models/upload/shipping.model");
const Order = require("../models/upload/order.model");

const RTO_REFERENCE_TYPE = "order_rto_charge";
const RTO_ALREADY_APPLIED_MESSAGE =
  "An RTO charge has already been applied for this shipment.";

const hasRtoChargeForShipping = async (shippingId) => {
  if (!shippingId) return false;
  const existing = await WalletTransaction.findOne({
    referenceType: RTO_REFERENCE_TYPE,
    referenceId: shippingId,
  }).lean();
  return Boolean(existing);
};

/** @deprecated use hasRtoChargeForShipping */
const hasManualRtoChargeForShipping = async ({ companyID, shippingId, awbNumber, orderId }) =>
  hasRtoChargeForShipping(shippingId);

const resolveShippingForAdminRto = async ({ companyID, awbNumber }) => {
  const normalized = normalizeCompanyID(companyID);
  const awb = String(awbNumber || "").trim();
  if (!awb) {
    return { ok: false, message: "AWB is required for shipment-specific RTO adjustments." };
  }
  const ship = await Shipping.findOne({ awbNumber: awb })
    .select("_id orderId awbNumber")
    .lean();
  if (!ship) {
    return { ok: false, message: "Shipment not found for the selected company and AWB." };
  }
  const order = await Order.findById(ship.orderId).select("companyID").lean();
  if (!order || normalizeCompanyID(order.companyID) !== normalized) {
    return { ok: false, message: "Shipment not found for the selected company and AWB." };
  }
  return { ok: true, shipping: ship };
};

const applyRtoWalletChargeOnStatusTransition = async ({
  shipping,
  order,
  previousStatus,
  newStatus,
  createdBy = null,
}) => {
  const next = String(newStatus || "").trim();
  const prev = String(previousStatus || "").trim();
  if (next !== "RTO" || prev === "RTO") {
    return { skipped: true, reason: "not_rto_transition" };
  }
  if (!shipping?._id || !order?._id) {
    return { skipped: true, reason: "missing_records" };
  }

  const companyID = order.companyID;
  if (!(await isWalletEnabledForCompany(companyID))) {
    return { skipped: true, reason: "wallet_disabled" };
  }

  const shippingId = shipping._id;

  const originalDebit = await WalletTransaction.findOne({
    referenceType: "order",
    referenceId: order._id,
  }).lean();

  if (!originalDebit) {
    return { skipped: true, reason: "no_original_shipment_debit" };
  }

  const amount = round2(originalDebit.amount);
  if (amount <= 0) {
    return { skipped: true, reason: "zero_original_debit" };
  }

  const awb = String(shipping.awbNumber || "").trim();
  const externalOrderId = String(order.externalOrderId || "").trim();
  const description = `RTO charge (same as original shipping) — AWB ${awb || "—"}`;

  const result = await applyWalletMutation({
    companyID,
    type: "debit",
    amount,
    category: "order_charge",
    description,
    referenceType: RTO_REFERENCE_TYPE,
    referenceId: shippingId,
    createdBy,
    allowNegativeBalance: true,
    meta: {
      displayDescription: "RTO shipment charge",
      externalOrderId,
      awbNumber: awb,
      orderId: String(order._id),
      shippingId: String(shippingId),
      originalShipmentDebitId: String(originalDebit._id),
      originalShipmentDebitAmount: amount,
      rtoCharge: true,
      rtoSource: "automatic_status_transition",
    },
  });

  if (result.duplicate) {
    return { skipped: true, reason: "already_charged", duplicate: true };
  }

  return result;
};

const applyAdminRtoWalletDebit = async ({
  companyID,
  amount,
  awbNumber,
  createdBy,
  meta = {},
}) => {
  const resolved = await resolveShippingForAdminRto({ companyID, awbNumber });
  if (!resolved.ok) {
    return { success: false, message: resolved.message };
  }
  const ship = resolved.shipping;
  const value = round2(amount);
  if (value <= 0) {
    return { success: false, message: "Amount must be greater than zero." };
  }

  const result = await applyWalletMutation({
    companyID,
    type: "debit",
    amount: value,
    category: "admin_debit",
    description: meta.displayDescription || "RTO charge",
    referenceType: RTO_REFERENCE_TYPE,
    referenceId: ship._id,
    createdBy,
    allowNegativeBalance: true,
    meta: {
      ...meta,
      adminReasonKey: "rto",
      awbNumber: ship.awbNumber,
      shippingId: String(ship._id),
      orderId: String(ship.orderId),
      rtoCharge: true,
      rtoSource: "admin_adjustment",
    },
  });

  if (result.duplicate) {
    return { success: false, message: RTO_ALREADY_APPLIED_MESSAGE, duplicate: true };
  }
  return result;
};

module.exports = {
  RTO_REFERENCE_TYPE,
  RTO_ALREADY_APPLIED_MESSAGE,
  hasRtoChargeForShipping,
  hasManualRtoChargeForShipping,
  resolveShippingForAdminRto,
  applyRtoWalletChargeOnStatusTransition,
  applyAdminRtoWalletDebit,
};