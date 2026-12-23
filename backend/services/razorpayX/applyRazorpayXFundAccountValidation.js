const CompanyBankAccount = require("../../models/companyBankAccount.model");
const {
  compareBeneficiaryNames,
  beneficiaryFingerprint,
} = require("../codRemittance/bankAccountPayoutEligibility");

const parseValidationEntity = (entity) => {
  if (!entity) return null;
  const results = entity.results || {};
  const fundAccount = entity.fund_account || {};
  const bankAccount = fundAccount.bank_account || {};
  return {
    id: entity.id || "",
    status: String(entity.status || "").toLowerCase(),
    registeredName: results.registered_name || bankAccount.name || "",
    accountStatus: results.account_status || "",
    details: results.details || entity.status_details?.description || "",
    nameMatchScore: results.name_match_score != null ? String(results.name_match_score) : "",
    failureReason:
      entity.status_details?.reason ||
      entity.status_details?.description ||
      results.details ||
      "",
    validatedAt: entity.created_at ? new Date(entity.created_at * 1000) : new Date(),
    bankName: bankAccount.bank_name || "",
    ifscCode: bankAccount.ifsc || bankAccount.bank_routing_code || "",
    fundAccountId: fundAccount.id || "",
  };
};

const resolveApiValidationStatus = (bank, parsed) => {
  if (!parsed) return { status: "uncertain", failureReason: "Missing validation payload" };
  if (parsed.status === "created") {
    return { status: "in_progress", failureReason: "" };
  }
  if (parsed.status === "failed") {
    return {
      status: "failed",
      failureReason: parsed.failureReason || parsed.details || "Bank account validation failed.",
    };
  }
  if (parsed.status !== "completed") {
    return {
      status: "uncertain",
      failureReason: parsed.failureReason || `Unexpected validation status: ${parsed.status}`,
    };
  }
  if (parsed.accountStatus && parsed.accountStatus !== "active") {
    return {
      status: "failed",
      failureReason: parsed.details || "Bank reported the account as invalid.",
    };
  }

  const nameCompare = compareBeneficiaryNames(
    bank.accountHolderName,
    parsed.registeredName,
    parsed.nameMatchScore
  );
  const providerScoreNum = Number(parsed.nameMatchScore);
  if (Number.isFinite(providerScoreNum) && providerScoreNum < 70) {
    return {
      status: "name_mismatch",
      failureReason:
        "RazorpayX name match score is below the approval threshold (score is advisory only, not proof of ownership). Admin review required.",
      nameCompare,
    };
  }
  if (nameCompare.result === "mismatch") {
    return {
      status: "name_mismatch",
      failureReason:
        "Registered beneficiary name does not closely match the submitted account holder name.",
      nameCompare,
    };
  }
  return { status: "validated", failureReason: "", nameCompare };
};

const applyRazorpayXFundAccountValidation = async (entity, { source = "unknown" } = {}) => {
  const parsed = parseValidationEntity(entity);
  if (!parsed?.id) {
    return { applied: false, reason: "missing_validation_id" };
  }

  const bank = await CompanyBankAccount.findOne({
    razorpayXValidationId: parsed.id,
    isDeleted: { $ne: true },
  });
  if (!bank) {
    return { applied: false, reason: "bank_not_found_for_validation", validationId: parsed.id };
  }

  const fp = beneficiaryFingerprint(bank);
  if (bank.razorpayXValidationFingerprint && bank.razorpayXValidationFingerprint !== fp) {
    return { applied: false, reason: "stale_bank_details", validationId: parsed.id };
  }

  const resolved = resolveApiValidationStatus(bank, parsed);
  const nameCompare =
    resolved.nameCompare ||
    compareBeneficiaryNames(bank.accountHolderName, parsed.registeredName, parsed.nameMatchScore);

  const statusChanged = bank.razorpayXValidationStatus !== resolved.status;
  const terminalIncoming = ["validated", "name_mismatch", "failed"].includes(resolved.status);
  const shouldResetAdminApproval = terminalIncoming && statusChanged;

  const update = {
    razorpayXValidationStatus: resolved.status,
    razorpayXValidationSource: "live_api",
    razorpayXValidationMode: "live",
    razorpayXValidationFailureReason: resolved.failureReason || "",
    razorpayXRegisteredName: parsed.registeredName || "",
    razorpayXNameMatchScore: nameCompare.providerScore || parsed.nameMatchScore || "",
    razorpayXNameMatchResult: nameCompare.result || "",
    razorpayXValidatedAt: terminalIncoming ? parsed.validatedAt : bank.razorpayXValidatedAt,
    razorpayXValidationFingerprint: fp,
    ...(parsed.fundAccountId ? { razorpayXFundAccountId: parsed.fundAccountId } : {}),
    ...(shouldResetAdminApproval
      ? {
          verificationStatus: "pending",
          verifiedBy: null,
          verifiedAt: null,
        }
      : {}),
  };

  const writeResult = await CompanyBankAccount.updateOne(
    { _id: bank._id, isDeleted: { $ne: true } },
    { $set: update }
  );
  if (!writeResult.matchedCount) {
    return { applied: false, reason: "bank_deleted_or_removed", validationId: parsed.id };
  }

  return {
    applied: true,
    companyID: bank.companyID,
    validationId: parsed.id,
    status: resolved.status,
    source,
  };
};

module.exports = {
  parseValidationEntity,
  resolveApiValidationStatus,
  applyRazorpayXFundAccountValidation,
};