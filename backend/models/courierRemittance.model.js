const mongoose = require("mongoose");

const COURIER_REMITTANCE_ITEM_SCHEMA = new mongoose.Schema(
  {
    awbNumber: { type: String, default: "", trim: true },
    codAmount: { type: Number, default: 0 },
    matchType: {
      type: String,
      enum: ["matched", "unmatched", "duplicate", "amount_mismatch"],
      required: true,
    },
    codSettlementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "CodSettlement",
      default: null,
    },
    message: { type: String, default: "" },
  },
  { _id: false }
);

const courierRemittanceSchema = new mongoose.Schema(
  {
    batchRef: { type: String, required: true, unique: true, trim: true },
    uploadedFileName: { type: String, default: "" },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    items: { type: [COURIER_REMITTANCE_ITEM_SCHEMA], default: [] },
    stats: {
      matched: { type: Number, default: 0 },
      unmatched: { type: Number, default: 0 },
      duplicate: { type: Number, default: 0 },
      amount_mismatch: { type: Number, default: 0 },
    },
    totalMatchedAmount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["draft", "confirmed", "verified", "rejected"],
      default: "draft",
      index: true,
    },
    bankReceiptVerified: { type: Boolean, default: false },
    bankReceiptRemarks: { type: String, default: "" },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verifiedAt: { type: Date, default: null },
    confirmedAt: { type: Date, default: null },
    razorpayXReady: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CourierRemittance", courierRemittanceSchema);