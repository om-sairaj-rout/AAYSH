const assert = require("assert");
const {
  buildWeightMismatchView,
  resolveTransactionDisplayWeightKg,
  weightKgToGramLabel,
} = require("./walletTransactionWeightDisplay");

const ORD100419_ORIGINAL_META = {
  chargeableWeight: 0.2,
  zone: "North Zone",
  externalOrderId: "ORD100419",
  awbNumber: "100475022776",
};

const ORD100419_DELTA_ROW = {
  _id: "6b1079f679998f7e999ff24f",
  type: "debit",
  amount: 169.92,
  referenceType: "order_charge_delta",
  meta: {
    orderId: "6b1079c079998f7e999ff24e9",
    previousCharge: 73.16,
    newCharge: 243.08,
    chargeableWeight: 5,
    newChargeableWeight: 5,
    previousChargeableWeight: 5,
    beforeSnapshot: {
      externalOrderId: "ORD100419",
      weight: 5,
      chargeableWeight: 5,
      walletChargeAmount: 73.16,
    },
    afterSnapshot: {
      externalOrderId: "ORD100419",
      weight: 5,
      chargeableWeight: 5,
      walletChargeAmount: 243.08,
    },
    fieldChanges: [
      {
        field: "walletChargeAmount",
        label: "Wallet charge",
        before: "₹73.16",
        after: "₹243.08",
      },
    ],
  },
};

const mismatch = buildWeightMismatchView(ORD100419_DELTA_ROW, {
  originalDebitMeta: ORD100419_ORIGINAL_META,
});

assert.ok(mismatch);
assert.strictEqual(mismatch.previousChargeableWeightKg, 0.2);
assert.strictEqual(mismatch.updatedChargeableWeightKg, 5);
assert.strictEqual(mismatch.chargeableWeightDiffKg, 4.8);
assert.strictEqual(mismatch.previousChargeInr, 73.16);
assert.strictEqual(mismatch.updatedChargeInr, 243.08);
assert.strictEqual(mismatch.chargeDiffInr, 169.92);
assert.strictEqual(mismatch.additionalDebitInr, 169.92);

const originalRow = {
  referenceType: "order",
  meta: { chargeableWeight: 0.2 },
};
assert.strictEqual(resolveTransactionDisplayWeightKg(originalRow), 0.2);
assert.strictEqual(weightKgToGramLabel(0.2), "200 gm");

const deltaDisplay = {
  referenceType: "order_charge_delta",
  meta: { newChargeableWeight: 5, chargeableWeight: 5 },
};
assert.strictEqual(resolveTransactionDisplayWeightKg(deltaDisplay), 5);
assert.strictEqual(weightKgToGramLabel(5), "5000 gm");

assert.strictEqual(weightKgToGramLabel(null), "Not available");

console.log("walletTransactionWeightDisplay.test.js: all assertions passed");