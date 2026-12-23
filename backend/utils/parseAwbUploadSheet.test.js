const assert = require("assert");
const XLSX = require("xlsx");
const {
  parseAwbUploadSheetBuffer,
  isInventoryHeaderToken,
} = require("./parseAwbUploadSheet");
const { AWB_PRECISION_LOST_MESSAGE } = require("../services/codRemittance/parseDelhiveryCodExcel");

const ACTUAL_FILE_AWBS = [
  400016627270, 400016627288, 400016627297, 400016627306, 400016627315,
  400016627324, 400016627333, 400016627342, 400016627351, 400016627360,
  400016627378, 400016627387, 400016627396, 400016627405, 400016627414,
  400016627423, 400016627432, 400016627441, 400016627450, 400016627468,
  400016627477, 400016627486, 400016627495, 400016627504,
];

const writeSheetBuffer = (rows) => {
  const sheet = {};
  rows.forEach((row, i) => {
    const [cell, col = "A"] = Array.isArray(row) ? row : [row];
    if (cell && typeof cell === "object" && cell.t) {
      sheet[`${col}${i + 1}`] = cell;
    } else if (cell === "" || cell == null) {
      sheet[`${col}${i + 1}`] = { t: "s", v: "" };
    } else if (typeof cell === "number") {
      sheet[`${col}${i + 1}`] = { t: "n", v: cell };
    } else {
      sheet[`${col}${i + 1}`] = { t: "s", v: String(cell) };
    }
  });
  sheet["!ref"] = `A1:A${rows.length}`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};

const buildNoHeaderNumericSheetBuffer = () => {
  const rows = [...ACTUAL_FILE_AWBS];
  for (let i = 0; i < 8; i += 1) rows.push("");
  return writeSheetBuffer(rows);
};

const noHeader = parseAwbUploadSheetBuffer(buildNoHeaderNumericSheetBuffer());
assert.strictEqual(noHeader.error, null);
assert.strictEqual(noHeader.awbNumbers.length, 24);
assert.deepStrictEqual(noHeader.awbNumbers, ACTUAL_FILE_AWBS.map(String));
assert.strictEqual(noHeader.awbNumbers[0], "400016627270");
assert.strictEqual(noHeader.awbNumbers[23], "400016627504");
assert.strictEqual(noHeader.summary.validUnique, 24);

[
  "AWB",
  "AWB NUMBER",
  "AWB NO",
  "AWB NO.",
  "WAYBILL NUMBER",
  "DOCKET NUMBER",
  "TRACKING ID",
  "SR NO",
].forEach((label) => {
  const only = parseAwbUploadSheetBuffer(writeSheetBuffer([label]));
  assert.strictEqual(only.awbNumbers.length, 0, `header-only: ${label}`);
  assert.ok(only.summary.headerRowsSkipped >= 1, `header skipped: ${label}`);
});

const waybillThenAwbs = parseAwbUploadSheetBuffer(
  writeSheetBuffer(["WAYBILL NUMBER", ACTUAL_FILE_AWBS[0], ACTUAL_FILE_AWBS[1]])
);
assert.deepStrictEqual(waybillThenAwbs.awbNumbers, [
  String(ACTUAL_FILE_AWBS[0]),
  String(ACTUAL_FILE_AWBS[1]),
]);
assert.ok(!waybillThenAwbs.awbNumbers.some((a) => /waybill/i.test(a)));

const docketThenAwbs = parseAwbUploadSheetBuffer(
  writeSheetBuffer(["DOCKET NUMBER", 68046510004476])
);
assert.deepStrictEqual(docketThenAwbs.awbNumbers, ["68046510004476"]);

const repeatedHeaders = parseAwbUploadSheetBuffer(
  writeSheetBuffer([
    ACTUAL_FILE_AWBS[0],
    "AWB NUMBER",
    ACTUAL_FILE_AWBS[1],
    "DOCKET NO",
    ACTUAL_FILE_AWBS[2],
  ])
);
assert.deepStrictEqual(repeatedHeaders.awbNumbers, [
  String(ACTUAL_FILE_AWBS[0]),
  String(ACTUAL_FILE_AWBS[1]),
  String(ACTUAL_FILE_AWBS[2]),
]);

assert.strictEqual(isInventoryHeaderToken("AWB_NUMBER"), true);
assert.strictEqual(isInventoryHeaderToken("waybill-no"), true);
const alphanumeric = parseAwbUploadSheetBuffer(writeSheetBuffer(["DLV-ABC12"]));
assert.deepStrictEqual(alphanumeric.awbNumbers, ["DLV-ABC12"]);

const leadingZero = parseAwbUploadSheetBuffer(
  writeSheetBuffer([{ t: "s", v: "068046510004476" }])
);
assert.deepStrictEqual(leadingZero.awbNumbers, ["068046510004476"]);

const formattedScientificDisplay = writeSheetBuffer([
  { t: "n", v: 400016627270, w: "4.00017E+11", z: "0.00E+00" },
  { t: "n", v: 400016627288, w: "4.00017E+11", z: "0.00E+00" },
]);
const scientific = parseAwbUploadSheetBuffer(formattedScientificDisplay);
assert.strictEqual(scientific.awbNumbers.length, 2);
assert.notStrictEqual(scientific.awbNumbers[0], scientific.awbNumbers[1]);

const dupes = parseAwbUploadSheetBuffer(
  writeSheetBuffer([ACTUAL_FILE_AWBS[0], ACTUAL_FILE_AWBS[0], ACTUAL_FILE_AWBS[1]])
);
assert.strictEqual(dupes.awbNumbers.length, 2);
assert.strictEqual(dupes.summary.duplicateInFileSkipped, 1);

const corruptedSci = parseAwbUploadSheetBuffer(writeSheetBuffer([{ t: "s", v: "6.80465E+13" }]));
assert.strictEqual(corruptedSci.awbNumbers.length, 0);
assert.strictEqual(corruptedSci.summary.invalidSkipped, 1);
assert.strictEqual(corruptedSci.invalidSamples[0].reason, AWB_PRECISION_LOST_MESSAGE);

const withHeaderBuffer = () => {
  const sheet = {
    A1: { t: "s", v: "AWB Number" },
    B1: { t: "s", v: "Notes" },
    A2: { t: "n", v: ACTUAL_FILE_AWBS[0] },
    A3: { t: "s", v: String(ACTUAL_FILE_AWBS[1]) },
    "!ref": "A1:B3",
  };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};

const withHeader = parseAwbUploadSheetBuffer(withHeaderBuffer());
assert.strictEqual(withHeader.awbNumbers.length, 2);
assert.strictEqual(withHeader.awbNumbers[0], "400016627270");

console.log("parseAwbUploadSheet.test.js: all assertions passed");