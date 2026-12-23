const assert = require("assert");
const { RTO_REFERENCE_TYPE } = require("./walletRtoCharge");

const run = async () => {
  const { applyRtoWalletChargeOnStatusTransition } = require("./walletRtoCharge");

  assert.strictEqual(RTO_REFERENCE_TYPE, "order_rto_charge");

  assert.strictEqual(
    (
      await applyRtoWalletChargeOnStatusTransition({
        shipping: { _id: "507f1f77bcf86cd799439011" },
        order: { _id: "507f1f77bcf86cd799439012", companyID: "ACME" },
        previousStatus: "In Transit",
        newStatus: "In Transit",
      })
    ).skipped,
    true
  );

  assert.strictEqual(
    (
      await applyRtoWalletChargeOnStatusTransition({
        shipping: null,
        order: null,
        previousStatus: "Shipped",
        newStatus: "RTO",
      })
    ).reason,
    "missing_records"
  );

  console.log("walletRtoCharge.test.js: all assertions passed");
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});