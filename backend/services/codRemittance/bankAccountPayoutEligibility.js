const {
  isRazorpayXLive,
  isRazorpayXTestBankSimulationEnabled,
} = require("../../config/razorpayXConfig");
const { beneficiaryFingerprint } = require("../razorpayX/ensureRazorpayXBeneficiary");

const RAZORPAYX_VALIDATION_STATUSES = new Set([
  "not_started",
  "in_progress",
  "validated",
  "failed",
  "name_mismatch",
  "uncertain",
]);

const TERMINAL_VALIDATION_STATUSES = new Set(["validated", "failed", "name_mismatch"]);

const normalizeName = (value) =>
  String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const tokenizeName = (value) => normalizeName(value).split(" ").filter(Boolean);

/** Local name comparison — not bank-certified. */
const compareBeneficiaryNames = (submittedName, registeredName, providerScore) => {
  const submitted = normalizeName(submittedName);
  const registered = normalizeName(registeredName);
  if (!submitted || !registered) {
    return { result: "unknown", label: "Name comparison unavailable", providerScore: "" };
  }
  if (submitted === registered) {
    return {
      result: "match",
      label: "Exact match (local comparison — not bank-certified)",
      providerScore: String(providerScore || ""),
    };
  }
  const a = tokenizeName(submitted);
  const b = tokenizeName(registered);
  const overlap = a.filter((t) => b.includes(t)).length;
  const ratio = overlap / Math.max(a.length, b.length);
  if (ratio >= 0.8) {
    return {
      result: "partial",
      label: "Partial match (local comparison — review recommended; not bank-certified)",
      providerScore: String(providerScore || ""),
    };
  }
  return {
    result: "mismatch",
    label: "Mismatch (local comparison — review required; not bank-certified)",
    providerScore: String(providerScore || ""),
  };
};

const validationFingerprintMatchesBank = (bank) => {
  if (!bank?.razorpayXValidationFingerprint) return false;
  return bank.razorpayXValidationFingerprint === beneficiaryFingerprint(bank);
};

const validationModeMatchesConfig = (bank) => {
  if (!bank?.razorpayXValidationMode) return false;
  const expected = isRazorpayXLive() ? "live" : "test";
  return bank.razorpayXValidationMode === expected;
};

const validationSourceAllowedForPayout = (bank) => {
  const source = bank?.razorpayXValidationSource || "";
  if (isRazorpayXLive()) {
    return source === "live_api";
  }
  if (source === "test_simulated") {
    return isRazorpayXTestBankSimulationEnabled();
  }
  return false;
};

/** API validation complete enough for admin review (not payout by itself). */
const isBankValidationPassedForCurrentMode = (bank) => {
  if (!bank || !validationFingerprintMatchesBank(bank)) return false;
  if (!validationModeMatchesConfig(bank)) return false;
  if (!validationSourceAllowedForPayout(bank)) return false;
  return TERMINAL_VALIDATION_STATUSES.has(bank.razorpayXValidationStatus) &&
    bank.razorpayXValidationStatus !== "failed";
};

/** Strict successful API validation (excludes name_mismatch). */
const isBankApiValidated = (bank) =>
  isBankValidationPassedForCurrentMode(bank) && bank.razorpayXValidationStatus === "validated";

const isLegacyManualVerified = (bank) =>
  Boolean(
    bank &&
      bank.verificationStatus === "verified" &&
      !isBankValidationPassedForCurrentMode(bank) &&
      bank.razorpayXValidationStatus === "not_started"
  );

const isBankAdminApproved = (bank) => bank?.verificationStatus === "verified";

const isBankEligibleForCodPayout = (bank) => {
  if (!bank || !bank.isActive) return false;
  return isBankValidationPassedForCurrentMode(bank) && isBankAdminApproved(bank);
};

/** Eligible for client activation (validated + approved; may be inactive). */
const isBankEligibleForActivation = (bank) => {
  if (!bank) return false;
  return isBankValidationPassedForCurrentMode(bank) && isBankAdminApproved(bank);
};

const getBankPayoutEligibilityReason = (bank) => {
  if (!bank) return { status: "missing", reason: "Company bank account details missing." };
  if (bank.verificationStatus === "rejected") {
    return {
      status: "rejected",
      reason: bank.verificationRemarks || "Bank account rejected by admin.",
    };
  }
  if (bank.razorpayXValidationStatus === "in_progress") {
    return { status: "in_progress", reason: "Bank account validation in progress." };
  }
  if (bank.razorpayXValidationStatus === "uncertain") {
    return {
      status: "uncertain",
      reason: "Bank validation status is uncertain. Refresh status before retrying.",
    };
  }
  if (bank.razorpayXValidationStatus === "failed") {
    return {
      status: "failed",
      reason: bank.razorpayXValidationFailureReason || "Bank account validation failed.",
    };
  }
  if (isLegacyManualVerified(bank)) {
    return {
      status: "legacy_manual",
      reason:
        "This account was manually approved before RazorpayX validation. Complete API bank validation and admin approval before payout.",
    };
  }
  if (bank.razorpayXValidationSource === "test_simulated" && isRazorpayXLive()) {
    return {
      status: "not_validated",
      reason:
        "Test-only simulated verification cannot authorize live-mode payouts. Complete live RazorpayX bank validation.",
    };
  }
  if (bank.razorpayXValidationSource === "live_api" && !isRazorpayXLive()) {
    return {
      status: "not_validated",
      reason:
        "Live validation records cannot authorize test-mode payouts while in test simulation policy.",
    };
  }
  if (!isBankValidationPassedForCurrentMode(bank)) {
    if (bank.razorpayXValidationStatus === "name_mismatch") {
      return {
        status: "name_mismatch",
        reason:
          bank.razorpayXValidationFailureReason ||
          "Registered beneficiary name does not match submitted name. Admin review required.",
      };
    }
    return {
      status: "not_validated",
      reason: "Bank account is not validated via RazorpayX.",
    };
  }
  if (
    isBankValidationPassedForCurrentMode(bank) &&
    isBankAdminApproved(bank) &&
    !bank.isActive
  ) {
    return {
      status: "inactive",
      reason: "Bank account is verified but not set as the active payout account.",
    };
  }
  if (!isBankAdminApproved(bank)) {
    if (bank.razorpayXValidationStatus === "name_mismatch") {
      return {
        status: "name_mismatch",
        reason:
          "Name mismatch flagged by validation. Document admin review before approval.",
      };
    }
    return {
      status: "pending_approval",
      reason: "Bank validated successfully. Awaiting admin approval.",
    };
  }
  return { status: "ready", reason: "" };
};

const resolveBankVerificationDisplayStatus = (bank) => {
  if (!bank) return "not_verified";
  const reason = getBankPayoutEligibilityReason(bank);
  switch (reason.status) {
    case "rejected":
      return "rejected";
    case "in_progress":
      return "verification_in_progress";
    case "uncertain":
      return "verification_in_progress";
    case "failed":
      return "validation_failed";
    case "name_mismatch":
      if (isBankValidationPassedForCurrentMode(bank) && !isBankAdminApproved(bank)) {
        return "bank_validated_pending_approval";
      }
      return "name_mismatch";
    case "legacy_manual":
      return "reverification_required";
    case "pending_approval":
      return "bank_validated_pending_approval";
    case "ready":
      return "verified_approved";
    default:
      return "not_verified";
  }
};

const resolveClientBankDisplayLabel = (displayStatus, bank) => {
  const labels = {
    not_verified: "Not Verified",
    verification_in_progress: "Verification In Progress",
    validation_failed: "Validation Failed",
    name_mismatch: "Name Mismatch",
    bank_validated_pending_approval: "Bank Validated — Pending Approval",
    verified_approved: "Verified & Approved",
    rejected: "Rejected",
    reverification_required: "Reverification Required",
  };
  let label = labels[displayStatus] || displayStatus;
  if (
    bank?.razorpayXValidationSource === "test_simulated" &&
    displayStatus === "verified_approved"
  ) {
    label = "Verified & Approved (Test Simulation — not bank-certified)";
  }
  return label;
};

module.exports = {
  RAZORPAYX_VALIDATION_STATUSES,
  TERMINAL_VALIDATION_STATUSES,
  compareBeneficiaryNames,
  beneficiaryFingerprint,
  validationFingerprintMatchesBank,
  validationModeMatchesConfig,
  validationSourceAllowedForPayout,
  isBankValidationPassedForCurrentMode,
  isBankApiValidated,
  isLegacyManualVerified,
  isBankAdminApproved,
  isBankEligibleForCodPayout,
  isBankEligibleForActivation,
  getBankPayoutEligibilityReason,
  resolveBankVerificationDisplayStatus,
  resolveClientBankDisplayLabel,
};