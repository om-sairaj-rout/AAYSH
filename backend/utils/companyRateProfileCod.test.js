const assert = require("assert");
const {
  DEFAULT_COD_CHARGE,
  parseCodChargeValue,
  resolveCodChargeForProfile,
  resolveCodChargeDisplay,
} = require("./companyRateProfileCod");
const { calculateFinalOrderRate } = require("./calculateFinalOrderRate");

assert.strictEqual(DEFAULT_COD_CHARGE, 70);
assert.strictEqual(parseCodChargeValue(0), 0);
assert.strictEqual(parseCodChargeValue("12.5"), 12.5);
assert.strictEqual(parseCodChargeValue(-1), null);
assert.strictEqual(parseCodChargeValue("x"), null);

assert.strictEqual(resolveCodChargeForProfile(null), 70);
assert.strictEqual(resolveCodChargeForProfile({}), 70);
assert.strictEqual(resolveCodChargeForProfile({ codCharge: 0 }), 0);
assert.strictEqual(resolveCodChargeForProfile({ codCharge: 55 }), 55);
assert.strictEqual(resolveCodChargeForProfile({ codCharge: null }), 70);

assert.strictEqual(resolveCodChargeDisplay({ codCharge: 0 }), 0);
assert.strictEqual(resolveCodChargeDisplay({}), 70);

const slabs = [
  {
    name: "S1",
    minWeight: 0,
    maxWeight: 5,
    incrementStep: 0.5,
    zoneRates: { "North Zone": { base: 50, additional: 10 } },
  },
];

(async () => {
  const codOrder = await calculateFinalOrderRate({
    companyID: "CO-A",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "COD",
    profile: { codCharge: 42 },
    slabs,
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(codOrder.success, true);
  assert.strictEqual(codOrder.breakdown.codCharge, 42);

  const prepaid = await calculateFinalOrderRate({
    companyID: "CO-A",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "Prepaid",
    profile: { codCharge: 42 },
    slabs,
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(prepaid.breakdown.codCharge, 0);

  const zeroCod = await calculateFinalOrderRate({
    companyID: "CO-B",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "COD",
    profile: { codCharge: 0 },
    slabs,
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(zeroCod.breakdown.codCharge, 0);

  const legacy = await calculateFinalOrderRate({
    companyID: "CO-C",
    service: "surface",
    weight: 1,
    zone: "North Zone",
    paymentMethod: "COD",
    profile: { docChargeBelow3kg: 0 },
    slabs,
    skipSlabResolve: true,
    deferFuelSurcharge: true,
  });
  assert.strictEqual(legacy.breakdown.codCharge, 70);

  console.log("companyRateProfileCod.test.js: all passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});