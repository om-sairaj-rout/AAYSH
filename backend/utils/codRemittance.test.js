const assert = require("assert");
const { buildTabFilter } = require("../services/codRemittance/syncCodSettlements");
const { parseAmount } = require("../services/codRemittance/parseDelhiveryCodExcel");
const { maskAccountNumber } = require("../services/codRemittance/bankAccountMask");

assert.deepStrictEqual(buildTabFilter("courier_pending"), {
  courierSettlementStatus: "courier_pending",
});

assert.deepStrictEqual(buildTabFilter("ready_for_payout"), {
  courierSettlementStatus: "verified",
  clientRemittanceStatus: "ready_for_payout",
  lockedForPayout: false,
});

assert.strictEqual(parseAmount("1,234.50"), 1234.5);
assert.strictEqual(maskAccountNumber("1234567890").endsWith("7890"), true);

console.log("codRemittance.test.js: all assertions passed");