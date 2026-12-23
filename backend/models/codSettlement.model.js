const mongoose = require("mongoose");

const COURIER_SETTLEMENT_STATUSES = [
  "courier_pending",
  "verified",
  "disputed",
  "failed",
];

const CLIENT_REMITTANCE_STATUSES = [
  "pending_remittance",
  "ready_for_payout",
  "processing",
  "remitted",
  "failed",
  "reversed",
];

const codSettlementSchema = new mongoose.Schema(
  {
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      unique: true,
      index: true,
    },
    shippingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shipping",
      required: true,
      unique: true,
      index: true,
    },
    externalOrderId: { type: String, default: "", trim: true, index: true },
    awbNumber: { type: String, default: "", trim: true, index: true },
    companyID: { type: String, required: true, trim: true, index: true },
    companyName: { type: String, default: "", trim: true },
    courierName: { type: String, default: "", trim: true },
    codAmount: { type: Number, required: true, min: 0 },
    shippingStatus: { type: String, default: "Delivered" },
    deliveredAt: { type: Date, default: null, index: true },
    courierSettlementStatus: {
      type: String,
      enum: COURIER_SETTLEMENT_STATUSES,
      default: "courier_pending",
      index: true,
    },
    clientRemittanceStatus: {
      type: String,
      enum: CLIENT_REMITTANCE_STATUSES,
      default: "pending_remittance",
      index: true,
    },
    courierRemittanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CourierRemittance",
      default: null,
    },
    clientRemittanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientRemittance",
      default: null,
    },
    remittedAt: { type: Date, default: null },
    utrNumber: { type: String, default: "", trim: true },
    lockedForPayout: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);

codSettlementSchema.index({ companyID: 1, deliveredAt: -1 });
codSettlementSchema.index({ awbNumber: 1, codAmount: 1 });

module.exports = mongoose.model("CodSettlement", codSettlementSchema);
module.exports.COURIER_SETTLEMENT_STATUSES = COURIER_SETTLEMENT_STATUSES;
module.exports.CLIENT_REMITTANCE_STATUSES = CLIENT_REMITTANCE_STATUSES;