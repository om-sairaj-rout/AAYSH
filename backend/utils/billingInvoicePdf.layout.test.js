const assert = require("assert");
const PDFDocument = require("pdfkit");
const {
  buildPdfBuffer,
  measureInvoiceRowHeight,
  measureTableHeaderHeight,
  resolvePdfTableLayout,
  countPdfPages,
  destinationColumnIndex,
} = require("./billingInvoicePdf");
const { lineToTableRow } = require("./billingInvoiceTable");

const sampleCompany = {
  companyName: "Fiberise Fit",
  address: "123 Sample Street, Andheri",
  city: "Mumbai",
  state: "Maharashtra",
  zip_code: "400001",
  gstin: "27AABCU9603R1ZM",
};

const baseTotals = {
  lineCount: 0,
  fuelSurchargePercent: 12,
  fuelSurcharge: 100,
  cgstPercent: 9,
  sgstPercent: 9,
  cgstAmount: 50,
  sgstAmount: 50,
  linesSubtotal: 10000,
  billAmount: 10200,
  amountInWords: "Ten Thousand Two Hundred Only",
};

const makeLine = (i, opts = {}) => ({
  awbNumber: `6804651000${String(i).padStart(4, "0")}`,
  bookingDate: "01/12/2026",
  destination:
    opts.longDest ||
    (i % 17 === 0 ? "VERY LONG DESTINATION NAME FOR WRAP TEST CITY" : "MUMBAI"),
  mode: "SUF",
  pcs: 1,
  chargeableWeight: 0.45,
  breakdown: { rovCharge: 6.75, docCharge: 10, codCharge: opts.cod ? 70 : 0 },
  displayAmount: 80,
  rowInvoiceNo: opts.invoiceNo != null ? String(opts.invoiceNo) : opts.withInv ? String(10000 + i) : "",
});

const buildInvoice = (lineCount, opts = {}) => {
  const lines = Array.from({ length: lineCount }, (_, i) =>
    makeLine(i + 1, {
      longDest: opts.longDest,
      withInv: opts.withInv,
      cod: opts.cod,
      invoiceNo: opts.perLineInv ? 20000 + i : undefined,
    })
  );
  return {
    invoiceMeta: {
      invoiceNumber: "INV-LAYOUT-TEST",
      invoiceDate: "2026-12-01",
      billPeriod: "01/11/2026 To 30/11/2026",
    },
    company: sampleCompany,
    totals: { ...baseTotals, lineCount: lines.length },
    lines,
  };
};

const docForMeasure = () =>
  new PDFDocument({ size: "A4", margin: 20, autoFirstPage: true });

(async () => {
  const doc = docForMeasure();
  const inv = buildInvoice(5, { withInv: true, cod: true });
  const printWidth = doc.page.width - 40;
  const layout = resolvePdfTableLayout(inv, printWidth);
  const desIdx = destinationColumnIndex(layout);
  assert.ok(desIdx >= 0, "DES column present");

  const headerH = measureTableHeaderHeight(doc, layout.columns);
  assert.ok(headerH >= 17, "table header height sane");

  const row = lineToTableRow(inv.lines[0], 0, layout);
  const rowH = measureInvoiceRowHeight(doc, row, layout.columns, desIdx);
  const longRow = lineToTableRow(
    makeLine(1, { longDest: "EXTREMELY LONG DESTINATION FOR HEIGHT CHECK METRO ZONE" }),
    0,
    layout
  );
  const longH = measureInvoiceRowHeight(doc, longRow, layout.columns, desIdx);
  assert.ok(longH >= rowH, "long destination row height >= normal");

  const single = await buildPdfBuffer(buildInvoice(3));
  assert.ok(single.length > 1000);
  assert.strictEqual(countPdfPages(single), 1, "3 lines should be single page");

  const medium = await buildPdfBuffer(buildInvoice(66));
  const mediumPages = countPdfPages(medium);
  assert.ok(mediumPages >= 2 && mediumPages <= 8, `66 lines pages=${mediumPages}`);

  const large = await buildPdfBuffer(buildInvoice(320));
  const largePages = countPdfPages(large);
  assert.ok(largePages >= 8 && largePages <= 30, `320 lines pages=${largePages}`);

  const invCols = await buildPdfBuffer(buildInvoice(40, { withInv: true, cod: true }));
  assert.ok(countPdfPages(invCols) >= 2);

  console.log("billingInvoicePdf.layout.test.js: all passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});