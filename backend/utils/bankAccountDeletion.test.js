const assert = require("assert");
const {
  buildBankDeleteEligibility,
  isRemittanceUnresolvedForBankDeletion,
} = require("../services/codRemittance/bankAccountDeletion");

const bankBase = {
  _id: "507f1f77bcf86cd799439011",
  isDeleted: false,
  isActive: false,
};

assert.strictEqual(
  buildBankDeleteEligibility({ ...bankBase, isActive: true }, false).canDelete,
  false
);
assert.match(
  buildBankDeleteEligibility({ ...bankBase, isActive: true }, false).deleteBlockReason,
  /Deactivate/i
);

assert.strictEqual(buildBankDeleteEligibility(bankBase, true).canDelete, false);
assert.match(buildBankDeleteEligibility(bankBase, true).deleteBlockReason, /payout/i);

assert.strictEqual(buildBankDeleteEligibility(bankBase, false).canDelete, true);

assert.strictEqual(
  isRemittanceUnresolvedForBankDeletion({ status: "processing" }),
  true
);
assert.strictEqual(
  isRemittanceUnresolvedForBankDeletion({
    status: "completed",
    paymentMethod: "razorpayx_payout",
    razorpayXStatus: "processed",
  }),
  false
);
assert.strictEqual(
  isRemittanceUnresolvedForBankDeletion({
    status: "failed",
    paymentMethod: "razorpayx_payout",
    razorpayXStatus: "processing",
  }),
  true
);
assert.strictEqual(
  isRemittanceUnresolvedForBankDeletion({
    status: "completed",
    paymentMethod: "manual_bank_transfer",
  }),
  false
);

console.log("bankAccountDeletion.test.js: all assertions passed");