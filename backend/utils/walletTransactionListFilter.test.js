const assert = require("assert");
const {
  buildTransactionListFilter,
  defaultCategoryClause,
} = require("./walletTransactionListFilter");
const { buildWeightRangeFilterClause } = require("./walletTransactionWeightRange");

assert.deepStrictEqual(defaultCategoryClause.$nin.includes("admin_credit"), true);

const below1 = buildWeightRangeFilterClause({ weightRange: "below1" });
assert.ok(below1.$or.length >= 3);

const filter = buildTransactionListFilter({
  companyID: "AAYSH-TEST",
  weightRange: "1to3",
  zoneLabel: "North East",
});

assert.strictEqual(filter.companyID, "AAYSH-TEST");
assert.ok(Array.isArray(filter.$and));
assert.strictEqual(filter.$and.length, 2);

console.log("walletTransactionListFilter.test.js: all assertions passed");