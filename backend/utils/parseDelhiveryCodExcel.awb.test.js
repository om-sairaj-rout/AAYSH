const assert = require("assert");
const XLSX = require("xlsx");
const {
  normalizeAwbFromCell,
  parseDelhiveryCodExcelBuffer,
  AWB_PRECISION_LOST_MESSAGE,
} = require("../services/codRemittance/parseDelhiveryCodExcel");

const TARGET_AWB = "68046510004476";

assert.strictEqual(
  normalizeAwbFromCell({ t: "n", v: 68046510004476 }).awb,
  TARGET_AWB
);

assert.strictEqual(normalizeAwbFromCell({ t: "s", v: TARGET_AWB }).awb, TARGET_AWB);

assert.strictEqual(
  normalizeAwbFromCell({ t: "s", v: "068046510004476" }).awb,
  "068046510004476"
);

assert.strictEqual(normalizeAwbFromCell({ t: "s", v: "DLV-ABC12" }).awb, "DLV-ABC12");

const formattedScientificText = normalizeAwbFromCell({
  t: "s",
  v: "6.80465E+13",
});
assert.strictEqual(formattedScientificText.awb, "");
assert.strictEqual(formattedScientificText.error, AWB_PRECISION_LOST_MESSAGE);

const buildWorkbookBuffer = (awbCell, amount = 100) => {
  const sheet = {
    A1: { t: "s", v: "AWB Number" },
    B1: { t: "s", v: "COD Amount Received" },
    C1: { t: "s", v: "Order ID" },
    A2: awbCell,
    B2: { t: "n", v: amount },
    C2: { t: "s", v: "ORD100394" },
    "!ref": "A1:C2",
  };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Data");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};

const numericAwbResult = parseDelhiveryCodExcelBuffer(
  buildWorkbookBuffer({ t: "n", v: 68046510004476 })
);
assert.strictEqual(numericAwbResult.error, null);
assert.strictEqual(numericAwbResult.rows.length, 1);
assert.strictEqual(numericAwbResult.rows[0].awbNumber, TARGET_AWB);
assert.strictEqual(numericAwbResult.rows[0].codAmount, 100);
assert.strictEqual(numericAwbResult.rows[0].externalOrderId, "ORD100394");

const textAwbResult = parseDelhiveryCodExcelBuffer(
  buildWorkbookBuffer({ t: "s", v: TARGET_AWB })
);
assert.strictEqual(textAwbResult.rows[0].awbNumber, TARGET_AWB);

const generalFormatted = parseDelhiveryCodExcelBuffer(
  buildWorkbookBuffer({
    t: "n",
    v: 68046510004476,
    w: "6.80465E+13",
    z: "0.00E+00",
  })
);
assert.strictEqual(generalFormatted.rows[0].awbNumber, TARGET_AWB);

console.log("parseDelhiveryCodExcel.awb.test.js: all assertions passed");