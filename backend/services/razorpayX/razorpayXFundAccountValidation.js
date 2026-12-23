const CompanyBankAccount = require("../../models/companyBankAccount.model");
const {
  isRazorpayXConfigured,
  isRazorpayXEnabled,
  isRazorpayXLive,
  getRazorpayXCredentials,
} = require("../../config/razorpayXConfig");
const { ensureRazorpayXFundAccountForBank } = require("./ensureRazorpayXBeneficiary");
const { razorpayXRequest } = require("./razorpayXHttp");
const {
  beneficiaryFingerprint,
  isBankValidationPassedForCurrentMode,
  validationFingerprintMatchesBank,
} = require("../codRemittance/bankAccountPayoutEligibility");
const { clearRazorpayXBalanceCache } = require("./razorpayXBalance");
const {
  applyRazorpayXFundAccountValidation,
  parseValidationEntity,
} = require("./applyRazorpayXFundAccountValidation");

const VALIDATION_AMOUNT_PAISE =
  Number(process.env.RAZORPAYX_VALIDATION_AMOUNT_PAISE) > 0
    ? Number(process.env.RAZORPAYX_VALIDATION_AMOUNT_PAISE)
    : 100;

const assertValidationAllowed = () => {
  if (!isRazorpayXEnabled() || !isRazorpayXConfigured()) {
    const err = new Error("RazorpayX is not configured or disabled.");
    err.code = "RAZORPAYX_NOT_CONFIGURED";
    throw err;
  }
  if (!isRazorpayXLive()) {
    const err = new Error(
      "RazorpayX Fund Account Validation is not available in test mode on Razorpay. Switch RAZORPAYX_MODE=live with IP allowlisting and an activated validation account, or use reconciliation after manual validation."
    );
    err.code = "RAZORPAYX_VALIDATION_LIVE_ONLY";
    throw err;
  }
};

const canReuseExistingValidation = (bank) =>
  isBankValidationPassedForCurrentMode(bank) &&
  validationFingerprintMatchesBank(bank) &&
  bank.razorpayXValidationSource === "live_api";

const initiateFundAccountValidation = async (bankDoc, { companyName = "", requestedBy = null } = {}) => {
  assertValidationAllowed();
  if (!bankDoc) {
    const err = new Error("Bank record not found.");
    err.code = "BANK_NOT_FOUND";
    throw err;
  }

  const fp = beneficiaryFingerprint(bankDoc);
  if (bankDoc.razorpayXValidationStatus === "in_progress" && bankDoc.razorpayXValidationFingerprint === fp) {
    const err = new Error("Bank validation is already in progress for these account details.");
    err.code = "VALIDATION_IN_PROGRESS";
    throw err;
  }

  if (canReuseExistingValidation(bankDoc)) {
    return {
      reused: true,
      validationId: bankDoc.razorpayXValidationId,
      status: bankDoc.razorpayXValidationStatus,
    };
  }

  const ensured = await ensureRazorpayXFundAccountForBank(bankDoc, { companyName });
  const { accountNumber } = getRazorpayXCredentials();

  const res = await razorpayXRequest({
    method: "POST",
    path: "/fund_accounts/validations",
    data: {
      account_number: accountNumber,
      fund_account: { id: ensured.fundAccountId },
      amount: VALIDATION_AMOUNT_PAISE,
      currency: "INR",
      notes: {
        companyID: bankDoc.companyID,
        fingerprint: fp.slice(0, 32),
      },
    },
  });

  if (!res.ok) {
    const msg =
      res.data?.error?.description || res.error || "Failed to initiate RazorpayX bank validation.";
    const err = new Error(msg);
    err.code = res.uncertain ? "VALIDATION_UNCERTAIN" : "VALIDATION_FAILED";
    throw err;
  }

  const entity = res.data || {};
  const validationId = entity.id || "";
  const providerStatus = String(entity.status || "created").toLowerCase();

  await CompanyBankAccount.updateOne(
    { _id: bankDoc._id, isDeleted: { $ne: true } },
    {
      $set: {
        razorpayXValidationId: validationId,
        razorpayXValidationStatus: "in_progress",
        razorpayXValidationFailureReason: "",
        razorpayXValidationFingerprint: fp,
        razorpayXValidationMode: "live",
        razorpayXValidationSource: "live_api",
        razorpayXValidationRequestedAt: new Date(),
        razorpayXValidationRequestedBy: requestedBy,
        verificationStatus: "pending",
        verificationRemarks: "",
        verifiedBy: null,
        verifiedAt: null,
        razorpayXContactId: ensured.contactId,
        razorpayXFundAccountId: ensured.fundAccountId,
        razorpayXBeneficiaryFingerprint: fp,
      },
    }
  );

  if (providerStatus === "completed" || providerStatus === "failed") {
    await applyRazorpayXFundAccountValidation(entity, { source: "create_validation" });
  }
  clearRazorpayXBalanceCache();

  return {
    reused: false,
    validationId,
    status: providerStatus,
    fundAccountId: ensured.fundAccountId,
    amountPaise: VALIDATION_AMOUNT_PAISE,
  };
};

const refreshFundAccountValidation = async (bankDoc) => {
  if (!bankDoc?.razorpayXValidationId) {
    const err = new Error("No RazorpayX validation id on record.");
    err.code = "VALIDATION_NOT_FOUND";
    throw err;
  }
  const fp = beneficiaryFingerprint(bankDoc);
  if (bankDoc.razorpayXValidationFingerprint && bankDoc.razorpayXValidationFingerprint !== fp) {
    const err = new Error("Bank details changed since validation was requested.");
    err.code = "STALE_BANK_DETAILS";
    throw err;
  }

  const res = await razorpayXRequest({
    method: "GET",
    path: `/fund_accounts/validations/${bankDoc.razorpayXValidationId}`,
  });
  if (!res.ok) {
    const msg =
      res.data?.error?.description || res.error || "Unable to fetch RazorpayX validation status.";
    const err = new Error(msg);
    err.code = "VALIDATION_REFRESH_FAILED";
    throw err;
  }

  const parsed = parseValidationEntity(res.data);
  await applyRazorpayXFundAccountValidation(res.data, { source: "fetch_validation" });
  return parsed;
};

const retryFundAccountValidation = async (bankDoc, options) => {
  if (bankDoc?.razorpayXValidationStatus === "uncertain") {
    const err = new Error(
      "Validation status is uncertain. Refresh status first; do not start another paid validation until the prior request is resolved."
    );
    err.code = "VALIDATION_UNCERTAIN";
    throw err;
  }
  if (bankDoc?.razorpayXValidationStatus === "in_progress") {
    try {
      return await refreshFundAccountValidation(bankDoc);
    } catch (error) {
      if (error.code !== "VALIDATION_REFRESH_FAILED") throw error;
      const err = new Error(
        "Validation is still in progress and status could not be refreshed. Try again later before initiating a new validation."
      );
      err.code = "VALIDATION_IN_PROGRESS";
      throw err;
    }
  }
  if (bankDoc?.razorpayXValidationStatus !== "failed") {
    const err = new Error("Retry is only available after a failed validation.");
    err.code = "VALIDATION_RETRY_NOT_ALLOWED";
    throw err;
  }
  return initiateFundAccountValidation(bankDoc, options);
};

module.exports = {
  assertValidationAllowed,
  initiateFundAccountValidation,
  refreshFundAccountValidation,
  retryFundAccountValidation,
  VALIDATION_AMOUNT_PAISE,
};