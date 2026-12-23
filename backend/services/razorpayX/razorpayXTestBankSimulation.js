const crypto = require("crypto");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const { isRazorpayXTestBankSimulationEnabled } = require("../../config/razorpayXConfig");
const {
  beneficiaryFingerprint,
  isBankValidationPassedForCurrentMode,
} = require("../codRemittance/bankAccountPayoutEligibility");

const buildSimulatedValidationId = (companyID, fingerprint) => {
  const hash = crypto.createHash("sha256").update(`${companyID}|${fingerprint}`).digest("hex");
  return `sim_test_fav_${hash.slice(0, 24)}`;
};

/**
 * Test-mode only — does not call RazorpayX. Never usable when RAZORPAYX_MODE=live.
 */
const initiateSimulatedTestBankValidation = async (
  bankDoc,
  { requestedBy = null, acknowledgeTestOnly = false } = {}
) => {
  if (!isRazorpayXTestBankSimulationEnabled()) {
    const err = new Error(
      "Test bank simulation is disabled. Set RAZORPAYX_TEST_BANK_SIMULATION=true with RAZORPAYX_MODE=test and test credentials."
    );
    err.code = "TEST_SIMULATION_DISABLED";
    throw err;
  }
  if (!acknowledgeTestOnly) {
    const err = new Error("Explicit acknowledgement is required for test-only simulated verification.");
    err.code = "TEST_SIMULATION_ACK_REQUIRED";
    throw err;
  }
  if (!bankDoc) {
    const err = new Error("Bank record not found.");
    err.code = "BANK_NOT_FOUND";
    throw err;
  }

  const fp = beneficiaryFingerprint(bankDoc);
  if (
    bankDoc.razorpayXValidationStatus === "in_progress" &&
    bankDoc.razorpayXValidationFingerprint === fp
  ) {
    const err = new Error("Bank validation is already in progress for these account details.");
    err.code = "VALIDATION_IN_PROGRESS";
    throw err;
  }

  if (
    isBankValidationPassedForCurrentMode(bankDoc) &&
    bankDoc.razorpayXValidationSource === "test_simulated" &&
    bankDoc.razorpayXValidationFingerprint === fp
  ) {
    return {
      reused: true,
      simulated: true,
      validationId: bankDoc.razorpayXValidationId,
      status: bankDoc.razorpayXValidationStatus,
    };
  }

  const validationId = buildSimulatedValidationId(bankDoc.companyID, fp);
  const now = new Date();

  await CompanyBankAccount.updateOne(
    { _id: bankDoc._id, isDeleted: { $ne: true } },
    {
      $set: {
        razorpayXValidationId: validationId,
        razorpayXValidationStatus: "validated",
        razorpayXValidationSource: "test_simulated",
        razorpayXValidationMode: "test",
        razorpayXValidationFailureReason: "",
        razorpayXValidationFingerprint: fp,
        razorpayXValidatedAt: now,
        razorpayXValidationRequestedAt: now,
        razorpayXValidationRequestedBy: requestedBy,
        razorpayXRegisteredName: bankDoc.accountHolderName,
        razorpayXNameMatchScore: "",
        razorpayXNameMatchResult: "simulated",
        verificationStatus: "pending",
        verificationRemarks: "",
        verifiedBy: null,
        verifiedAt: null,
      },
    }
  );

  return {
    reused: false,
    simulated: true,
    validationId,
    status: "validated",
    label:
      "Test-only simulated verification (not bank-certified). Admin approval still required.",
  };
};

module.exports = {
  buildSimulatedValidationId,
  initiateSimulatedTestBankValidation,
};