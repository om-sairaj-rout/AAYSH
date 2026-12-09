const assert = require("assert");
const {
  buildTabFilter,
  buildCodSettlementSyncUpdate,
} = require("../services/codRemittance/syncCodSettlements");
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

const syncUpdate = buildCodSettlementSyncUpdate({
  order: {
    _id: "507f1f77bcf86cd799439011",
    companyID: "ACME01",
    externalOrderId: "ORD-1",
  },
  ship: {
    _id: "507f1f77bcf86cd799439012",
    awbNumber: "AWB123",
    courierName: "Delhivery",
    shippingStatus: "Delivered",
    deliveredAt: new Date("2026-01-01"),
  },
  companyName: "Acme",
  codAmount: 500,
});

const insertKeys = Object.keys(syncUpdate.$setOnInsert);
const setKeys = Object.keys(syncUpdate.$set);
const overlap = insertKeys.filter((key) => setKeys.includes(key));
assert.strictEqual(
  overlap.length,
  0,
  `CodSettlement sync update must not overlap $set and $setOnInsert: ${overlap.join(", ")}`
);
assert.strictEqual(syncUpdate.$setOnInsert.courierSettlementStatus, "courier_pending");
assert.strictEqual(syncUpdate.$set.externalOrderId, "ORD-1");
assert.strictEqual(syncUpdate.$set.codAmount, 500);

console.log("codRemittance.test.js: all assertions passed");