const assert = require("assert");
const {
  normalizeAwb,
  buildAwbOwnershipErrors,
} = require("./excelInvoiceAwbValidation");

assert.strictEqual(normalizeAwb("  ab 12 "), "AB12");

const errors = buildAwbOwnershipErrors({
  awbRows: [{ awb: "AWB100", rowNumber: 5 }],
  companyID: "AAYSH-000001",
  ownerByAwb: new Map([["AWB100", "AAYSH-000002"]]),
});
assert.strictEqual(errors.length, 1);
assert.match(errors[0].message, /Row 5/);
assert.match(errors[0].message, /AWB100/);

const ok = buildAwbOwnershipErrors({
  awbRows: [{ awb: "AWB200", rowNumber: 2 }],
  companyID: "AAYSH-000001",
  ownerByAwb: new Map([["AWB200", "AAYSH-000001"]]),
});
assert.strictEqual(ok.length, 0);

const missing = buildAwbOwnershipErrors({
  awbRows: [{ awb: "NEW999", rowNumber: 3 }],
  companyID: "AAYSH-000001",
  ownerByAwb: new Map(),
});
assert.strictEqual(missing.length, 0);

console.log("excelInvoiceAwbValidation.test.js: all assertions passed");