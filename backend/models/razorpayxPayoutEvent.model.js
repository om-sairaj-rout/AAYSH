const mongoose = require("mongoose");

const razorpayxPayoutEventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, trim: true },
    payoutId: { type: String, default: "", trim: true, index: true },
    remittanceId: { type: String, default: "", trim: true, index: true },
    eventType: { type: String, default: "", trim: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: null },
    processedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RazorpayxPayoutEvent", razorpayxPayoutEventSchema);