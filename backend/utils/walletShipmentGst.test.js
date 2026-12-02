const assert = require("assert");
const {
  applyShipmentGst,
  computeWalletDebitFromBreakdown,
  enrichRateBreakdownWithShipmentGst,
} = require("./walletShipmentGst");

const breakdown = {
  subtotalBeforeFuel: 200,
  finalRate: 220,
  fuelSurcharge: 20,
};

const walletDebit = computeWalletDebitFromBreakdown(breakdown, 50, { includeFuel: false });
assert.strictEqual(walletDebit.baseAmount, 250);
assert.strictEqual(walletDebit.gstAmount, 45);
assert.strictEqual(walletDebit.totalAmount, 295);

const enriched = enrichRateBreakdownWithShipmentGst(breakdown, 0);
assert.strictEqual(enriched.shipmentChargeBeforeGst, 220);
assert.strictEqual(enriched.shipmentGstAmount, 39.6);
assert.strictEqual(enriched.shipmentPayableWithGst, 259.6);

const gstOnly = applyShipmentGst(50);
assert.strictEqual(gstOnly.totalAmount, 59);

console.log("walletShipmentGst.test.js: all assertions passed");