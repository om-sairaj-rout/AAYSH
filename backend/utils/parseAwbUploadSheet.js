const XLSX = require("xlsx");
const {
  normalizeAwbFromCell,
} = require("../services/codRemittance/parseDelhiveryCodExcel");

const normalizeHeaderToken = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Exact normalized labels — must not use substring match (would reject valid AWBs). */
const INVENTORY_HEADER_TOKENS = new Set([
  "awb",
  "awbnumber",
  "awbno",
  "waybill",
  "waybillnumber",
  "waybillno",
  "docket",
  "docketnumber",
  "docketno",
  "trackingnumber",
  "trackingid",
  "consignmentnumber",
  "consignmentno",
  "serialnumber",
  "srno",
  "lrnum",
  "lrnumber",
]);

const isInventoryHeaderToken = (value) => {
  const token = normalizeHeaderToken(value);
  if (!token) return false;
  return INVENTORY_HEADER_TOKENS.has(token);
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

const rowHasAnyCell = (sheet, rowIndex, colStart, colEnd) => {
  for (let c = colStart; c <= colEnd; c += 1) {
    if (headerCellToText(getSheetCell(sheet, rowIndex, c))) return true;
  }
  return false;
};

const findAwbColumnFromHeaderRow = (sheet, headerRowIndex, colStart, colEnd) => {
  for (let c = colStart; c <= colEnd; c += 1) {
    const text = headerCellToText(getSheetCell(sheet, headerRowIndex, c));
    if (isInventoryHeaderToken(text)) return c;
  }
  return colStart;
};

const rowLooksLikeAwbHeader = (sheet, rowIndex, colStart, colEnd) => {
  for (let c = colStart; c <= colEnd; c += 1) {
    const text = headerCellToText(getSheetCell(sheet, rowIndex, c));
    if (isInventoryHeaderToken(text)) return true;
  }
  return false;
};

/**
 * Parse AWB numbers from an Excel/CSV upload buffer (inventory upload).
 * Reads raw cell values so numeric AWBs are not collapsed by formatted scientific notation.
 */
const parseAwbUploadSheetBuffer = (buffer) => {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: true });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || !sheet["!ref"]) {
    return {
      awbNumbers: [],
      summary: {
        totalRowsScanned: 0,
        emptyRows: 0,
        invalidSkipped: 0,
        headerRowsSkipped: 0,
        duplicateInFileSkipped: 0,
        validUnique: 0,
      },
      invalidSamples: [],
      error: "Excel file is empty",
    };
  }

  const range = XLSX.utils.decode_range(sheet["!ref"]);
  let dataStartRow = range.s.r;
  let awbCol = range.s.c;

  if (rowLooksLikeAwbHeader(sheet, range.s.r, range.s.c, range.e.c)) {
    awbCol = findAwbColumnFromHeaderRow(sheet, range.s.r, range.s.c, range.e.c);
    dataStartRow = range.s.r + 1;
  }

  const seen = new Set();
  const awbNumbers = [];
  let totalRowsScanned = 0;
  let emptyRows = 0;
  let invalidSkipped = 0;
  let headerRowsSkipped = rowLooksLikeAwbHeader(sheet, range.s.r, range.s.c, range.e.c)
    ? 1
    : 0;
  let duplicateInFileSkipped = 0;
  const invalidSamples = [];

  for (let r = dataStartRow; r <= range.e.r; r += 1) {
    if (!rowHasAnyCell(sheet, r, range.s.c, range.e.c)) {
      emptyRows += 1;
      continue;
    }
    totalRowsScanned += 1;

    const cell = getSheetCell(sheet, r, awbCol);
    const rawText = headerCellToText(cell);

    if (isInventoryHeaderToken(rawText)) {
      headerRowsSkipped += 1;
      continue;
    }

    const { awb, error } = normalizeAwbFromCell(cell);
    const trimmed = String(awb || "").trim();

    if (!trimmed) {
      if (error) {
        invalidSkipped += 1;
        if (invalidSamples.length < 5) {
          invalidSamples.push({ row: r + 1, reason: error });
        }
      } else {
        emptyRows += 1;
      }
      continue;
    }

    if (isInventoryHeaderToken(trimmed)) {
      headerRowsSkipped += 1;
      continue;
    }

    if (seen.has(trimmed)) {
      duplicateInFileSkipped += 1;
      continue;
    }
    seen.add(trimmed);
    awbNumbers.push(trimmed);
  }

  return {
    awbNumbers,
    summary: {
      totalRowsScanned,
      emptyRows,
      invalidSkipped,
      headerRowsSkipped,
      duplicateInFileSkipped,
      validUnique: awbNumbers.length,
      totalDetected:
        awbNumbers.length + duplicateInFileSkipped + invalidSkipped + headerRowsSkipped,
    },
    invalidSamples,
    error: null,
  };
};

module.exports = {
  parseAwbUploadSheetBuffer,
  normalizeHeaderToken,
  isInventoryHeaderToken,
  INVENTORY_HEADER_TOKENS,
};