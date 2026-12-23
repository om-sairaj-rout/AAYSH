const mongoose = require("mongoose");

const companyBankAccountSchema = new mongoose.Schema(
  {
    companyID: { type: String, required: true, trim: true, index: true },
    accountHolderName: { type: String, required: true, trim: true },
    bankName: { type: String, required: true, trim: true },
    accountNumber: { type: String, required: true, trim: true },
    ifscCode: { type: String, required: true, trim: true, uppercase: true },
    accountType: {
      type: String,
      enum: ["savings", "current"],
      default: "current",
    },
    isActive: { type: Boolean, default: false, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verificationStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
      index: true,
    },
    verificationRemarks: { type: String, default: "" },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verifiedAt: { type: Date, default: null },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    submittedAt: { type: Date, default: null },
    razorpayXContactId: { type: String, default: "", trim: true },
    razorpayXFundAccountId: { type: String, default: "", trim: true },
    razorpayXBeneficiaryFingerprint: { type: String, default: "", trim: true, index: true },
    razorpayXValidationId: { type: String, default: "", trim: true, index: true },
    razorpayXValidationStatus: {
      type: String,
      enum: ["not_started", "in_progress", "validated", "failed", "name_mismatch", "uncertain"],
      default: "not_started",
      index: true,
    },
    razorpayXValidationMode: {
      type: String,
      enum: ["", "test", "live"],
      default: "",
    },
    razorpayXValidationSource: {
      type: String,
      enum: ["", "live_api", "test_simulated"],
      default: "",
      index: true,
    },
    razorpayXValidatedAt: { type: Date, default: null },
    razorpayXValidationFailureReason: { type: String, default: "" },
    razorpayXRegisteredName: { type: String, default: "" },
    razorpayXNameMatchScore: { type: String, default: "" },
    razorpayXNameMatchResult: { type: String, default: "" },
    razorpayXValidationFingerprint: { type: String, default: "", trim: true },
    razorpayXValidationRequestedAt: { type: Date, default: null },
    razorpayXValidationRequestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

companyBankAccountSchema.index(
  { companyID: 1, accountNumber: 1, ifscCode: 1 },
  {
    unique: true,
    partialFilterExpression: { isDeleted: false },
    name: "companyID_1_accountNumber_1_ifscCode_1",
  }
);

companyBankAccountSchema.index(
  { companyID: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true, isDeleted: false },
    name: "companyID_one_active_bank",
  }
);

module.exports = mongoose.model("CompanyBankAccount", companyBankAccountSchema);