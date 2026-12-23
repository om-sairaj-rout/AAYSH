const assert = require("assert");
const {
  RAZORPAYX_COD_PAYOUT_NARRATION,
  isValidRazorpayXPayoutNarration,
} = require("../services/razorpayX/razorpayXPayoutNarration");

assert.strictEqual(RAZORPAYX_COD_PAYOUT_NARRATION, "Aaysh COD Remittance");
assert.strictEqual(RAZORPAYX_COD_PAYOUT_NARRATION.length <= 30, true);
assert.strictEqual(isValidRazorpayXPayoutNarration(RAZORPAYX_COD_PAYOUT_NARRATION), true);

const invalidCompanyStyle = `COD AAYSH-000008`.slice(0, 30);
assert.strictEqual(isValidRazorpayXPayoutNarration(invalidCompanyStyle), false);

console.log("razorpayXPayoutNarration.test.js: all assertions passed");