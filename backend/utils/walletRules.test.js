const assert = require("assert");
const { validateRechargeAmount } = require("./walletRechargeValidation");
const { round2 } = require("./walletService");
const { applyShipmentGst } = require("./walletShipmentGst");

// --- Recharge validation ---
assert.strictEqual(validateRechargeAmount(499).ok, false);
assert.strictEqual(validateRechargeAmount(500).ok, true);
assert.strictEqual(validateRechargeAmount(1000).ok, true);
assert.strictEqual(validateRechargeAmount(1500).ok, true);
assert.strictEqual(validateRechargeAmount(600).ok, false);
assert.strictEqual(validateRechargeAmount(800).ok, false);
assert.strictEqual(validateRechargeAmount(500.01).ok, false);

// --- Unlimited negative balance allowed on charge deltas (no floor) ---
assert.strictEqual(round2(100 - 120), -20);
assert.strictEqual(round2(-400 - 150), -550);

// --- Shipment GST ---
const gst = applyShipmentGst(100);
assert.strictEqual(gst.baseAmount, 100);
assert.strictEqual(gst.gstAmount, 18);
assert.strictEqual(gst.totalAmount, 118);

console.log("walletRules.test.js: all assertions passed");