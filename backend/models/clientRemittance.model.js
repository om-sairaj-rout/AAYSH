const mongoose = require("mongoose");

const clientRemittanceSchema = new mongoose.Schema(
  {
    remittanceId: { type: String, required: true, unique: true, trim: true },
    companyID: { type: String, required: true, trim: true, index: true },
    companyName: { type: String, default: "", trim: true },
    codSettlementIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "CodSettlement",
      },
    ],
    shipmentCount: { type: Number, default: 0 },
    totalPayableAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ["processing", "completed", "failed"],
      default: "processing",
      index: true,
    },
    paymentMethod: {
      type: String,
      enum: ["manual_bank_transfer", "razorpayx_payout"],
      default: "manual_bank_transfer",
    },
    utrNumber: { type: String, default: "", trim: true, index: true },
    paymentDate: { type: Date, default: null },
    paymentProofPath: { type: String, default: "" },
    remarks: { type: String, default: "" },
    beneficiarySnapshot: {
      accountHolderName: { type: String, default: "" },
      bankName: { type: String, default: "" },
      accountNumberMasked: { type: String, default: "" },
      ifscCode: { type: String, default: "" },
      accountType: { type: String, default: "" },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    completedAt: { type: Date, default: null },
    razorpayXPayoutId: { type: String, default: "" },
    razorpayXStatus: { type: String, default: "" },
    razorpayXWebhookPayload: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

clientRemittanceSchema.index({ companyID: 1, createdAt: -1 });

module.exports = mongoose.model("ClientRemittance", clientRemittanceSchema);