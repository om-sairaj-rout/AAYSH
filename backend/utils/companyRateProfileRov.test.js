const assert = require("assert");
const {
  resolveRovPercent,
  isRovEnabledForProfile,
  computeRovCharge,
  parseRovPercentValue,
  LEGACY_DEFAULT_ROV_PERCENT,
} = require("./companyRateProfileRov");

assert.strictEqual(parseRovPercentValue(-1), null);
assert.strictEqual(parseRovPercentValue(101), null);
assert.strictEqual(parseRovPercentValue(0.2), 0.2);

assert.strictEqual(
  resolveRovPercent({ rovIncluded: true }),
  LEGACY_DEFAULT_ROV_PERCENT
);
assert.strictEqual(resolveRovPercent({ rovIncluded: false }), 0);
assert.strictEqual(resolveRovPercent({ rovPercent: 0.5, rovIncluded: false }), 0.5);

const charge = computeRovCharge(10000, { rovPercent: 0.2 });
assert.strictEqual(charge.rovCharge, 20);
assert.strictEqual(charge.rovPercent, 0.2);
assert.strictEqual(isRovEnabledForProfile({ rovPercent: 0.1 }), true);
assert.strictEqual(isRovEnabledForProfile({ rovPercent: 0 }), false);

const { calculateFinalOrderRate } = require("./calculateFinalOrderRate");

(async () => {
  const legacy = await calculateFinalOrderRate({
    companyID: "TEST-CO",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "Prepaid",
    invoiceValue: 10000,
    profile: { rovIncluded: true },
    slabs: [
      {
        name: "S1",
        minWeight: 0,
        maxWeight: 5,
        incrementStep: 0.5,
        zoneRates: { "North Zone": { base: 50, additional: 10 } },
      },
    ],
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(legacy.success, true);
  assert.strictEqual(legacy.breakdown.rovCharge, 30);
  assert.strictEqual(legacy.breakdown.rovPercent, 0.3);

  const custom = await calculateFinalOrderRate({
    companyID: "TEST-CO",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "Prepaid",
    invoiceValue: 10000,
    profile: { rovPercent: 0.5, rovIncluded: true },
    slabs: [
      {
        name: "S1",
        minWeight: 0,
        maxWeight: 5,
        incrementStep: 0.5,
        zoneRates: { "North Zone": { base: 50, additional: 10 } },
      },
    ],
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(custom.breakdown.rovCharge, 50);
  assert.strictEqual(custom.breakdown.rovPercent, 0.5);

  console.log("companyRateProfileRov.test.js: all passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});