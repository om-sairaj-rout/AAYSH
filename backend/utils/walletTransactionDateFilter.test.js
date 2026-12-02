const assert = require("assert");
const { resolveWalletCreatedAtRange } = require("./walletTransactionDateFilter");

const ordDebitAt = new Date("2026-12-02T19:35:42.694Z");
const range = resolveWalletCreatedAtRange("2026-12-03", "2026-12-03");
assert.ok(
  ordDebitAt >= range.$gte && ordDebitAt <= range.$lte,
  "ORD100416 debit (IST calendar 2026-12-03) must be inside IST day filter"
);

const oldBrokenEnd = new Date("2026-12-02");
oldBrokenEnd.setHours(23, 59, 59, 999);
assert.ok(
  ordDebitAt > oldBrokenEnd,
  "prior local endOfDay on YYYY-MM-DD cut off late UTC debits on the same UTC date"
);

console.log("walletTransactionDateFilter.test.js: all assertions passed");