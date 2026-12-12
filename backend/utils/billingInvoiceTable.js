const {
  lineDisplayAmount,
  lineRovCharge,
  lineOdaCharge,
  round2,
} = require("./billingInvoiceTotals");

/** Exact column order per reference PDF (Type removed). */
const BASE_TABLE_HEADERS = [
  "SR.",
  "AWB",
  "DATE",
  "DES",
  "MODE",
  "PCS",
  "ROV",
  "DOC",
  "ODA",
  "WEIGHT",
  "AMT",
];

const ROW_INVOICE_NO_HEADER = "INVOICE NO.";

const TABLE_ALIGN_BASE = [
  "center",
  "left",
  "center",
  "left",
  "center",
  "center",
  "right",
  "right",
  "right",
  "right",
  "right",
];

/** Width weights — scaled to printable width in PDF/Excel exporters. */
const WIDTH_WEIGHTS_WITHOUT_INV = [26, 84, 40, 84, 34, 26, 38, 38, 36, 42, 91];
const WIDTH_WEIGHTS_WITH_INV = [24, 76, 52, 38, 78, 32, 24, 36, 36, 34, 40, 88];

const formatMoney = (value) => round2(value).toFixed(2);

const lineDocCharge = (line) =>
  Number(
    line.docChg ??
      line.docketChg ??
      (Number(line.breakdown?.docCharge || 0) + Number(line.breakdown?.codCharge || 0))
  ) || 0;

const invoiceLinesShowRowInvoiceNo = (lines = []) =>
  lines.some((line) => String(line.rowInvoiceNo ?? "").trim() !== "");

const scaleWidthsToTotal = (weights, targetTotal) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights;
  const scaled = weights.map((w) => Math.max(8, Math.floor((w / sum) * targetTotal)));
  let diff = targetTotal - scaled.reduce((a, b) => a + b, 0);
  let i = scaled.length - 1;
  while (diff !== 0 && i >= 0) {
    scaled[i] += diff > 0 ? 1 : -1;
    diff += diff > 0 ? -1 : 1;
    i -= 1;
  }
  return scaled;
};

const resolveInvoiceTableLayout = (invoice, options = {}) => {
  const lines = invoice?.lines || [];
  const showRowInvoiceNo = invoiceLinesShowRowInvoiceNo(lines);
  const targetWidth = options.targetWidth || 544;

  let headers;
  let align;
  let weightTemplate;
  if (showRowInvoiceNo) {
    headers = ["SR.", "AWB", ROW_INVOICE_NO_HEADER, ...BASE_TABLE_HEADERS.slice(2)];
    align = ["center", "left", "left", ...TABLE_ALIGN_BASE.slice(2)];
    weightTemplate = options.widthTemplate || WIDTH_WEIGHTS_WITH_INV;
  } else {
    headers = [...BASE_TABLE_HEADERS];
    align = [...TABLE_ALIGN_BASE];
    weightTemplate = options.widthTemplate || WIDTH_WEIGHTS_WITHOUT_INV;
  }

  const widths = scaleWidthsToTotal(weightTemplate, targetWidth);

  const columns = headers.map((label, index) => ({
    key: String(index),
    label,
    width: widths[index],
    align: align[index],
  }));

  return {
    showRowInvoiceNo,
    headers,
    columns,
    tableWidth: columns.reduce((sum, col) => sum + col.width, 0),
  };
};

const lineToTableRow = (line, index, layout) => {
  const resolved =
    layout && layout.columns
      ? layout
      : resolveInvoiceTableLayout({ lines: [line] });

  const cells = [
    index + 1,
    line.awbNumber || "",
  ];

  if (resolved.showRowInvoiceNo) {
    cells.push(String(line.rowInvoiceNo ?? "").trim());
  }

  cells.push(
    line.bookingDate || "",
    line.destination || String(line.destinationCity || "").toUpperCase(),
    line.mode || "",
    Number(line.pcs ?? line.noOfBoxes ?? 1),
    formatMoney(lineRovCharge(line)),
    formatMoney(lineDocCharge(line)),
    formatMoney(lineOdaCharge(line)),
    Number(line.chargeableWeight || 0).toFixed(3),
    formatMoney(lineDisplayAmount(line))
  );

  return cells;
};

/** @deprecated Use resolveInvoiceTableLayout — kept for importers expecting fixed headers. */
const TABLE_HEADERS = BASE_TABLE_HEADERS;

module.exports = {
  BASE_TABLE_HEADERS,
  TABLE_HEADERS,
  ROW_INVOICE_NO_HEADER,
  formatMoney,
  lineDocCharge,
  invoiceLinesShowRowInvoiceNo,
  resolveInvoiceTableLayout,
  lineToTableRow,
};