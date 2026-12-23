const assert = require("assert");
const {
  compareBeneficiaryNames,
  isBankEligibleForCodPayout,
  isBankValidationPassedForCurrentMode,
  getBankPayoutEligibilityReason,
  resolveBankVerificationDisplayStatus,
  beneficiaryFingerprint,
} = require("../services/codRemittance/bankAccountPayoutEligibility");
const {
  resolveApiValidationStatus,
  parseValidationEntity,
} = require("../services/razorpayX/applyRazorpayXFundAccountValidation");
const { paiseToRupees, pickBalanceItem } = require("../services/razorpayX/razorpayXBalance");
const { buildSimulatedValidationId } = require("../services/razorpayX/razorpayXTestBankSimulation");

assert.strictEqual(paiseToRupees(12550), 125.5);
assert.strictEqual(paiseToRupees("100"), 1);

const baseBank = {
  companyID: "ACME",
  accountNumber: "1234567890",
  ifscCode: "HDFC0000001",
  accountHolderName: "Acme Pvt Ltd",
};
const fp = beneficiaryFingerprint(baseBank);

const liveValidated = {
  ...baseBank,
  isActive: true,
  verificationStatus: "verified",
  razorpayXValidationStatus: "validated",
  razorpayXValidationMode: "live",
  razorpayXValidationSource: "live_api",
  razorpayXValidationFingerprint: fp,
};
process.env.RAZORPAYX_ENABLED = "true";
process.env.RAZORPAYX_KEY_ID = "rzp_test_x";
process.env.RAZORPAYX_KEY_SECRET = "secret";
process.env.RAZORPAYX_ACCOUNT_NUMBER = "123456789281";
process.env.RAZORPAYX_MODE = "live";
assert.strictEqual(isBankEligibleForCodPayout(liveValidated), true);

process.env.RAZORPAYX_MODE = "test";
process.env.RAZORPAYX_TEST_BANK_SIMULATION = "true";
assert.strictEqual(
  isBankEligibleForCodPayout(liveValidated),
  false,
  "live validation must not authorize test-mode payout eligibility"
);
assert.ok(
  getBankPayoutEligibilityReason(liveValidated).reason.includes("Live validation"),
  "live validation blocked under test config"
);

const testSimValidated = {
  ...baseBank,
  isActive: true,
  verificationStatus: "verified",
  razorpayXValidationStatus: "validated",
  razorpayXValidationMode: "test",
  razorpayXValidationSource: "test_simulated",
  razorpayXValidationFingerprint: fp,
  razorpayXValidationId: buildSimulatedValidationId("ACME", fp),
};
assert.strictEqual(isBankEligibleForCodPayout(testSimValidated), true);

process.env.RAZORPAYX_MODE = "live";
assert.strictEqual(
  isBankEligibleForCodPayout(testSimValidated),
  false,
  "simulated verification must not authorize live payout"
);

const pendingSim = {
  ...testSimValidated,
  verificationStatus: "pending",
};
process.env.RAZORPAYX_MODE = "test";
assert.strictEqual(isBankEligibleForCodPayout(pendingSim), false);
assert.strictEqual(
  resolveBankVerificationDisplayStatus(pendingSim),
  "bank_validated_pending_approval"
);

process.env.RAZORPAYX_MODE = "live";
const bankValidatedPendingApproval = {
  ...baseBank,
  verificationStatus: "pending",
  razorpayXValidationStatus: "validated",
  razorpayXValidationMode: "live",
  razorpayXValidationSource: "live_api",
  razorpayXValidationFingerprint: fp,
};
assert.strictEqual(isBankEligibleForCodPayout(bankValidatedPendingApproval), false);

const legacyManual = {
  ...baseBank,
  verificationStatus: "verified",
  razorpayXValidationStatus: "not_started",
};
assert.strictEqual(isBankEligibleForCodPayout(legacyManual), false);

const nameMismatch = {
  ...baseBank,
  verificationStatus: "pending",
  razorpayXValidationStatus: "name_mismatch",
  razorpayXValidationMode: "live",
  razorpayXValidationSource: "live_api",
  razorpayXValidationFingerprint: fp,
};
assert.strictEqual(isBankValidationPassedForCurrentMode(nameMismatch), true);
assert.strictEqual(isBankEligibleForCodPayout(nameMismatch), false);

const nameMismatchApproved = { ...nameMismatch, isActive: true, verificationStatus: "verified" };
process.env.RAZORPAYX_MODE = "live";
assert.strictEqual(isBankEligibleForCodPayout(nameMismatchApproved), true);

const parsed = parseValidationEntity({
  id: "fav_test",
  status: "completed",
  results: { account_status: "active", registered_name: "Totally Different", name_match_score: "40" },
});
const resolved = resolveApiValidationStatus({ accountHolderName: "Acme Pvt Ltd" }, parsed);
assert.strictEqual(resolved.status, "name_mismatch");
assert.ok(resolved.failureReason.includes("advisory"));

assert.strictEqual(compareBeneficiaryNames("Gaurav Kumar", "Gaurav Kumar", "").result, "match");
assert.strictEqual(compareBeneficiaryNames("Gaurav Kumar", "John Doe", "").result, "mismatch");

try {
  pickBalanceItem([{ account_number: "111", available_amount: 100 }], "222");
  assert.fail("expected account mismatch error");
} catch (error) {
  assert.strictEqual(error.code, "RAZORPAYX_BALANCE_ACCOUNT_MISMATCH");
}

console.log("razorpayXBankValidation.test.js: all assertions passed");