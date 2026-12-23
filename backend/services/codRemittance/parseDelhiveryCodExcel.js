const XLSX = require("xlsx");

const normalizeHeader = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const AWB_HEADERS = ["awb", "awbnumber", "waybill", "waybillno", "lrnum", "lrnumber"];
const AMOUNT_HEADERS = [
  "codamountreceived",
  "codamount",
  "cod",
  "amount",
  "remittanceamount",
  "collectableamount",
  "cashcollectable",
];
const ORDER_HEADERS = ["orderid", "externalorderid", "orderno", "order"];
const COURIER_HEADERS = ["couriername", "courier"];
const DATE_HEADERS = ["paymentdate", "settlementdate", "date"];
const UTR_HEADERS = ["utr", "paymentreference", "referenceno", "utrpaymentreference"];
const REMARKS_HEADERS = ["remarks", "remark", "notes"];

const SCIENTIFIC_TEXT_RE = /^[+-]?\d+(?:\.\d+)?[eE][+-]?\d+$/;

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

const parseAmountFromCell = (cell) => {
  if (!cell) return null;
  if (cell.t === "n" && Number.isFinite(cell.v)) {
    return Math.round(Number(cell.v) * 100) / 100;
  }
  return parseAmount(cell.v ?? cell.w);
};

const countSignificantDigits = (scientificText) => {
  const m = String(scientificText)
    .trim()
    .match(/^[+-]?(\d+)(?:\.(\d*))?[eE]/i);
  if (!m) return 0;
  const combined = `${m[1]}${m[2] || ""}`.replace(/^0+/, "");
  return combined.length;
};

const AWB_PRECISION_LOST_MESSAGE =
  "AWB was stored in scientific notation and full digits were lost in Excel. Re-save the AWB as Text or as a numeric cell showing all digits (not 6.80E+13) before uploading.";

const normalizeAwbFromCell = (cell) => {
  if (!cell || cell.v == null || cell.v === "") {
    return { awb: "", error: null };
  }

  if (cell.t === "n" && typeof cell.v === "number") {
    if (!Number.isFinite(cell.v)) {
      return { awb: "", error: "Invalid AWB number cell" };
    }
    if (Math.abs(cell.v) > Number.MAX_SAFE_INTEGER) {
      return { awb: "", error: AWB_PRECISION_LOST_MESSAGE };
    }
    const rounded = Math.round(cell.v);
    if (Math.abs(cell.v - rounded) > 1e-9) {
      return { awb: "", error: "AWB must be a whole number" };
    }
    return { awb: String(rounded), error: null };
  }

  if (cell.t === "b") {
    return { awb: cell.v ? "1" : "0", error: null };
  }

  if (cell.t === "d" && cell.v instanceof Date) {
    return { awb: "", error: "AWB cell contains a date, not an AWB number" };
  }

  const text = String(cell.v ?? "").trim();
  if (!text) {
    return { awb: "", error: null };
  }

  if (SCIENTIFIC_TEXT_RE.test(text)) {
    const sig = countSignificantDigits(text);
    const numeric = Number(text);
    if (!Number.isFinite(numeric)) {
      return { awb: "", error: "Invalid AWB scientific notation" };
    }
    if (Math.abs(numeric) > Number.MAX_SAFE_INTEGER) {
      return { awb: "", error: AWB_PRECISION_LOST_MESSAGE };
    }
    const rounded = Math.round(numeric);
    const expMatch = text.match(/[eE]([+-]?\d+)$/);
    const exp = expMatch ? parseInt(expMatch[1], 10) : 0;
    const resultDigits = String(Math.abs(rounded)).length;
    if (exp >= 10 && sig <= 12 && resultDigits >= 10) {
      return { awb: "", error: AWB_PRECISION_LOST_MESSAGE };
    }
    return { awb: String(rounded), error: null };
  }

  if (/^[+-]?\d+(\.\d+)?$/.test(text)) {
    if (text.includes(".")) {
      return { awb: "", error: "AWB must be a whole number" };
    }
    return { awb: text.replace(/^\+/, ""), error: null };
  }

  return { awb: text.replace(/\s+/g, ""), error: null };
};

const getSheetCell = (sheet, rowIndex, colIndex) => {
  const addr = XLSX.utils.encode_cell({ r: rowIndex, c: colIndex });
  return sheet[addr];
};

const headerCellToText = (cell) => {
  if (!cell) return "";
  if (cell.t === "n") return String(cell.v);
  return String(cell.v ?? "").trim();
};

const optionalCellToText = (sheet, rowIndex, colIndex) => {
  const cell = getSheetCell(sheet, rowIndex, colIndex);
  if (!cell) return "";
  if (cell.t === "d" && cell.v instanceof Date) {
    return cell.v.toISOString().slice(0, 10);
  }
  if (cell.t === "n") return String(cell.v);
  return String(cell.v ?? "").trim();
};

const isSampleAwbRow = (awbNumber) => {
  const upper = String(awbNumber || "").trim().toUpperCase();
  return upper.startsWith("SAMPLE") || upper.includes("SAMPLE-AWB");
};

const parseDelhiveryCodExcelBuffer = (buffer) => {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetName =
    workbook.SheetNames.find((n) => normalizeHeader(n) === "data") ||
    workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) {
    return { rows: [], error: "Excel file is empty" };
  }

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  let headerRowIndex = -1;
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    let nonEmpty = false;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const cell = getSheetCell(sheet, r, c);
      if (headerCellToText(cell)) {
        nonEmpty = true;
        break;
      }
    }
    if (nonEmpty) {
      headerRowIndex = r;
      break;
    }
  }

  if (headerRowIndex < 0) {
    return { rows: [], error: "Could not detect header row" };
  }

  const headers = [];
  for (let c = range.s.c; c <= range.e.c; c += 1) {
    headers.push(headerCellToText(getSheetCell(sheet, headerRowIndex, c)));
  }

  const awbCol = findColumnIndex(headers, AWB_HEADERS);
  const amountCol = findColumnIndex(headers, AMOUNT_HEADERS);
  const orderCol = findColumnIndex(headers, ORDER_HEADERS);
  const courierCol = findColumnIndex(headers, COURIER_HEADERS);
  const dateCol = findColumnIndex(headers, DATE_HEADERS);
  const utrCol = findColumnIndex(headers, UTR_HEADERS);
  const remarksCol = findColumnIndex(headers, REMARKS_HEADERS);

  if (awbCol < 0 || amountCol < 0) {
    return {
      rows: [],
      error:
        "Required columns not found. Include AWB Number and COD Amount Received columns.",
    };
  }

  const parsed = [];
  let skippedSamples = 0;
  for (let r = headerRowIndex + 1; r <= range.e.r; r += 1) {
    const awbCell = getSheetCell(sheet, r, awbCol);
    const amountCell = getSheetCell(sheet, r, amountCol);
    const { awb: awbNumber, error: awbParseError } = normalizeAwbFromCell(awbCell);
    const codAmount = parseAmountFromCell(amountCell);

  const rowHasContent =
      awbNumber ||
      awbParseError ||
      codAmount != null ||
      (orderCol >= 0 && optionalCellToText(sheet, r, orderCol));
    if (!rowHasContent) continue;

    if (awbParseError) {
      parsed.push({
        awbNumber: "",
        awbParseError,
        codAmount,
        externalOrderId: orderCol >= 0 ? optionalCellToText(sheet, r, orderCol) : "",
        courierName: courierCol >= 0 ? optionalCellToText(sheet, r, courierCol) : "",
        paymentDate: dateCol >= 0 ? optionalCellToText(sheet, r, dateCol) : "",
        courierUtr: utrCol >= 0 ? optionalCellToText(sheet, r, utrCol) : "",
        remarks: remarksCol >= 0 ? optionalCellToText(sheet, r, remarksCol) : "",
        rowNumber: r + 1,
      });
      continue;
    }

    if (!awbNumber) continue;
    if (isSampleAwbRow(awbNumber)) {
      skippedSamples += 1;
      continue;
    }

    parsed.push({
      awbNumber,
      codAmount,
      externalOrderId: orderCol >= 0 ? optionalCellToText(sheet, r, orderCol) : "",
      courierName: courierCol >= 0 ? optionalCellToText(sheet, r, courierCol) : "",
      paymentDate: dateCol >= 0 ? optionalCellToText(sheet, r, dateCol) : "",
      courierUtr: utrCol >= 0 ? optionalCellToText(sheet, r, utrCol) : "",
      remarks: remarksCol >= 0 ? optionalCellToText(sheet, r, remarksCol) : "",
      rowNumber: r + 1,
    });
  }

  return { rows: parsed, error: null, skippedSamples };
};

module.exports = {
  parseDelhiveryCodExcelBuffer,
  parseAmount,
  parseAmountFromCell,
  normalizeAwbFromCell,
  isSampleAwbRow,
  AWB_PRECISION_LOST_MESSAGE,
};