const assert = require("assert");
const {
  mapDelhiveryHttpResponse,
} = require("../services/delhivery/delhiveryCreateShipmentApi");
const {
  isDefiniteCmuFailure,
  formatDelhiveryUserError,
} = require("../services/delhivery/delhiveryUserFacingErrors");

const failManifest = {
  delhiveryResponse: {
    packages: [
      {
        waybill: "68046510004782",
        status: "Fail",
        remarks: ["Incorrect phone number(s) for order 1527876886"],
      },
    ],
  },
};

assert.strictEqual(isDefiniteCmuFailure(failManifest), true);
assert.ok(
  formatDelhiveryUserError(failManifest).includes("Incorrect phone number")
);

const httpMapped = mapDelhiveryHttpResponse({
  status: 200,
  data: failManifest.delhiveryResponse,
});
assert.strictEqual(httpMapped.error_code, "SHIPMENT_REJECTED");
assert.strictEqual(httpMapped.uncertain, undefined);

const {
  resolveDelhiveryCmuUserMessage,
} = require("../services/delhivery/delhiveryCmuUserMessage");
const { validateDelhiveryConsigneePhone } = require("../services/delhivery/delhiveryConsigneePhone");

const sample = {
  success: false,
  rmk: "An internal Error has occurred, Please get in touch with client.support@delhivery.com",
  packages: [
    {
      status: "Fail",
      remarks: ["Incorrect phone number(s) for order 1527876886"],
    },
  ],
};
assert.strictEqual(
  resolveDelhiveryCmuUserMessage(sample),
  "Incorrect phone number(s) for order 1527876886"
);
assert.strictEqual(
  formatDelhiveryUserError({
    lastError: sample.rmk,
    delhiveryResponse: sample,
  }),
  "Incorrect phone number(s) for order 1527876886"
);
assert.strictEqual(
  validateDelhiveryConsigneePhone({ billingPhone: "9999999999" }).ok,
  true
);
assert.strictEqual(
  validateDelhiveryConsigneePhone({ billingPhone: "12345" }).ok,
  false
);
assert.strictEqual(
  validateDelhiveryConsigneePhone({ billingPhone: "9876543210" }).ok,
  true
);

console.log("delhiveryAwbAssignment.test.js: all assertions passed");