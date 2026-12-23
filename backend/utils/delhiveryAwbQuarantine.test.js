const assert = require("assert");
const {
  detectWaybillConsumptionRejections,
  isWaybillConsumptionRejectionFor,
} = require("../services/delhivery/delhiveryAwbConsumptionRejection");
const {
  mapDelhiveryHttpResponse,
} = require("../services/delhivery/delhiveryCreateShipmentApi");

const poolRejectResponse = {
  success: false,
  packages: [
    {
      waybill: "POOL1796292231247",
      status: "Fail",
      serviceable: false,
      remarks: [
        "Unable to consume waybill POOL1796292231247 for AIREXPRESSCOURIERR FRANCHISE",
      ],
    },
  ],
};

assert.strictEqual(detectWaybillConsumptionRejections({ raw: poolRejectResponse }).length, 1);
assert.strictEqual(
  detectWaybillConsumptionRejections({ raw: poolRejectResponse })[0].waybill,
  "POOL1796292231247"
);
assert.strictEqual(
  isWaybillConsumptionRejectionFor({ raw: poolRejectResponse }, "POOL1796292231247"),
  true
);
assert.strictEqual(
  isWaybillConsumptionRejectionFor({ raw: poolRejectResponse }, "68046510005250"),
  false
);

const phoneFail = {
  packages: [
    {
      waybill: "68046510004782",
      status: "Fail",
      remarks: ["Incorrect phone number(s) for order 1527876886"],
    },
  ],
};
assert.strictEqual(detectWaybillConsumptionRejections({ raw: phoneFail }).length, 0);

const httpMapped = mapDelhiveryHttpResponse({
  status: 200,
  data: poolRejectResponse,
});
assert.strictEqual(httpMapped.error_code, "SHIPMENT_REJECTED");
assert.strictEqual(
  detectWaybillConsumptionRejections(httpMapped).length,
  1
);

const timeoutResult = {
  api_error: true,
  uncertain: true,
  error_code: "TIMEOUT",
  message: "Delhivery shipment request timed out.",
};
assert.strictEqual(detectWaybillConsumptionRejections(timeoutResult).length, 0);

console.log("delhiveryAwbQuarantine.test.js: all assertions passed");