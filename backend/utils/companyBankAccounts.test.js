const assert = require("assert");
const {
  buildPayoutBankSeal,
  assertPayoutBankSealMatches,
} = require("../services/codRemittance/companyBankAccounts");
const { beneficiaryFingerprint } = require("../services/razorpayX/ensureRazorpayXBeneficiary");
const {
  isBankEligibleForCodPayout,
} = require("../services/codRemittance/bankAccountPayoutEligibility");

const bank = {
  _id: "507f1f77bcf86cd799439011",
  companyID: "ACME",
  accountNumber: "1234567890",
  ifscCode: "HDFC0000001",
  accountHolderName: "Acme Pvt Ltd",
  isActive: true,
  verificationStatus: "verified",
  razorpayXValidationStatus: "validated",
  razorpayXValidationMode: "live",
  razorpayXValidationSource: "live_api",
  razorpayXValidationFingerprint: beneficiaryFingerprint({
    companyID: "ACME",
    accountNumber: "1234567890",
    ifscCode: "HDFC0000001",
    accountHolderName: "Acme Pvt Ltd",
  }),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};

process.env.RAZORPAYX_MODE = "live";
process.env.RAZORPAYX_ENABLED = "true";
process.env.RAZORPAYX_KEY_ID = "k";
process.env.RAZORPAYX_KEY_SECRET = "s";
process.env.RAZORPAYX_ACCOUNT_NUMBER = "123456789281";

assert.strictEqual(isBankEligibleForCodPayout({ ...bank, isActive: false }), false);
assert.strictEqual(isBankEligibleForCodPayout(bank), true);

const seal = buildPayoutBankSeal(bank);
assert.strictEqual(seal.bankAccountId, String(bank._id));
assert.doesNotThrow(() => assertPayoutBankSealMatches(seal, bank));

const changed = { ...bank, accountHolderName: "Other Name" };
assert.throws(() => assertPayoutBankSealMatches(seal, changed), (error) => {
  assert.strictEqual(error.code, "PAYOUT_BANK_CHANGED");
  return true;
});

assert.throws(() => assertPayoutBankSealMatches(null, bank), (error) => {
  assert.strictEqual(error.code, "PAYOUT_BANK_STALE");
  return true;
});

assert.throws(() => assertPayoutBankSealMatches({ bankAccountId: seal.bankAccountId, fingerprint: "tampered" }, bank), (error) => {
  assert.strictEqual(error.code, "PAYOUT_BANK_CHANGED");
  return true;
});

console.log("companyBankAccounts.test.js: all assertions passed");