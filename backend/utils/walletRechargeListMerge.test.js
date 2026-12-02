const assert = require("assert");
const {
  mergeRechargeListRows,
  paginateMergedRows,
} = require("./walletRechargeListMerge");

const online = {
  _id: "a1",
  companyID: "CO-1",
  amount: 500,
  status: "completed",
  createdAt: new Date("2026-01-10T10:00:00Z"),
  completedAt: new Date("2026-01-10T10:05:00Z"),
  transactionCode: "MRC-A1",
  providerPaymentId: "pay_1",
  notes: "online top-up",
};

const manual = {
  _id: "b1",
  companyID: "CO-1",
  type: "credit",
  category: "admin_credit",
  amount: 200,
  createdAt: new Date("2026-01-11T09:00:00Z"),
  description: "Manual wallet credit",
  meta: { adminReason: "Manual wallet credit", transactionCode: "MTX-B1" },
};

const merged = mergeRechargeListRows([online], [manual]);
assert.strictEqual(merged.length, 2);
assert.strictEqual(merged[0].paymentMethod, "Manual Credit");
assert.strictEqual(merged[0].sourceType, "manual");
assert.strictEqual(merged[1].paymentMethod, "Online");
assert.strictEqual(merged[1].bankTransactionId, "pay_1");

const page = paginateMergedRows(merged, 1, 1);
assert.strictEqual(page.rows.length, 1);
assert.strictEqual(page.pagination.total, 2);

const ids = new Set(merged.map((r) => r._id));
assert.strictEqual(ids.size, 2);

console.log("walletRechargeListMerge.test.js: all assertions passed");