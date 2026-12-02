const assert = require("assert");
const {
  isTransactionNotSupportedError,
  isTransientTransactionError,
} = require("./walletMongoSession");

assert.strictEqual(
  isTransactionNotSupportedError({ code: 20, message: "IllegalOperation" }),
  true
);
assert.strictEqual(
  isTransactionNotSupportedError({
    message: "Transaction numbers are only allowed on a replica set member",
  }),
  true
);
assert.strictEqual(isTransactionNotSupportedError({ code: 11000 }), false);
assert.strictEqual(isTransactionNotSupportedError(new Error("Other")), false);

assert.strictEqual(isTransientTransactionError({ code: 112 }), true);
assert.strictEqual(
  isTransientTransactionError({
    errorLabels: new Set(["TransientTransactionError"]),
  }),
  true
);
assert.strictEqual(isTransientTransactionError(new Error("Write conflict")), true);

console.log("walletMongoSession.test.js: all assertions passed");