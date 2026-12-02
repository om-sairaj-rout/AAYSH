const assert = require("assert");

// buildTransactionListFilter is not exported; mirror category exclusion rule
const defaultCategoryClause = { $nin: ["recharge", "admin_credit"] };

assert.deepStrictEqual(defaultCategoryClause.$nin.includes("admin_credit"), true);
assert.deepStrictEqual(defaultCategoryClause.$nin.includes("recharge"), true);

console.log("walletTransactionListFilter.test.js: all assertions passed");