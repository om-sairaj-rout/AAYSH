const assert = require("assert");
const { resolveZoneForExcelRow } = require("./billingInvoiceExcelZone");

(async () => {
const dehradun = await resolveZoneForExcelRow({
  des: "Dehradun",
  state: "",
  pincode: "",
  zoneText: "",
});
assert.strictEqual(dehradun.zone, "Rest of India");

const dehradunState = await resolveZoneForExcelRow({
  des: "Dehradun",
  state: "Uttarakhand",
  pincode: "",
  zoneText: "",
});
assert.strictEqual(dehradunState.zone, "North Zone");

const invalidPin = await resolveZoneForExcelRow({
  des: "Mumbai",
  pincode: "ABC",
  zoneText: "",
});
assert.ok(invalidPin.error);

const zoneColOnly = await resolveZoneForExcelRow({
  des: "Mumbai",
  pincode: "",
  zoneText: "North Zone",
});
assert.strictEqual(zoneColOnly.zone, "North Zone");

console.log("billingInvoiceExcelZone.test.js: all assertions passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});