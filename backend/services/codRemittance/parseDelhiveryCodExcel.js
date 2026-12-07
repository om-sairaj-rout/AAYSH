const XLSX = require("xlsx");

const normalizeHeader = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const AWB_HEADERS = ["awb", "awbnumber", "waybill", "waybillno", "lrnum", "lrnumber"];
const AMOUNT_HEADERS = [
  "codamount",
  "cod",
  "amount",
  "remittanceamount",
  "collectableamount",
  "cashcollectable",
];

const findColumnIndex = (headers, candidates) => {
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeader(headers[i]);
    if (candidates.includes(h)) return i;
  }
  for (let i = 0; i < headers.length; i += 1) {
    const h = normalizeHeader(headers[i]);
    if (candidates.some((c) => h.includes(c))) return i;
  }
  return -1;
};

const parseAmount = (value) => {
  if (value == null || value === "") return null;
  const cleaned = String(value).replace(/[,₹\s]/g, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
};

const parseDelhiveryCodExcelBuffer = (buffer) => {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!rows.length) {
    return { rows: [], error: "Excel file is empty" };
  }

  const headerRowIndex = rows.findIndex((row) =>
    row.some((cell) => normalizeHeader(cell).length > 0)
  );
  if (headerRowIndex < 0) {
    return { rows: [], error: "Could not detect header row" };
  }

  const headers = rows[headerRowIndex];
  const awbCol = findColumnIndex(headers, AWB_HEADERS);
  const amountCol = findColumnIndex(headers, AMOUNT_HEADERS);

  if (awbCol < 0 || amountCol < 0) {
    return {
      rows: [],
      error: "Required columns not found. Include AWB and COD amount columns.",
    };
  }

  const parsed = [];
  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const row = rows[i];
    const awbNumber = String(row[awbCol] || "").trim();
    const codAmount = parseAmount(row[amountCol]);
    if (!awbNumber) continue;
    parsed.push({ awbNumber, codAmount, rowNumber: i + 1 });
  }

  return { rows: parsed, error: null };
};

module.exports = { parseDelhiveryCodExcelBuffer, parseAmount };