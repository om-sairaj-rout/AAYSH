const assert = require("assert");
const {
  resolveInvoiceTableLayout,
  invoiceLinesShowRowInvoiceNo,
  lineToTableRow,
} = require("./billingInvoiceTable");

assert.strictEqual(invoiceLinesShowRowInvoiceNo([]), false);
assert.strictEqual(
  invoiceLinesShowRowInvoiceNo([{ rowInvoiceNo: "" }, { rowInvoiceNo: "  " }]),
  false
);
assert.strictEqual(
  invoiceLinesShowRowInvoiceNo([{ rowInvoiceNo: "INV-007" }]),
  true
);

const without = resolveInvoiceTableLayout({ lines: [{ awbNumber: "1" }] });
assert.strictEqual(without.showRowInvoiceNo, false);
assert.strictEqual(without.headers.includes("INVOICE NO."), false);
assert.strictEqual(without.headers.length, 11);

const withInv = resolveInvoiceTableLayout({
  lines: [{ awbNumber: "1", rowInvoiceNo: "00042" }],
});
assert.strictEqual(withInv.showRowInvoiceNo, true);
assert.ok(withInv.headers.includes("INVOICE NO."));
const row = lineToTableRow(
  { awbNumber: "AWB1", rowInvoiceNo: "00042", chargeableWeight: 1, mode: "SUF" },
  0,
  withInv
);
assert.strictEqual(row[2], "00042");

console.log("billingInvoiceTable.test.js: all passed");