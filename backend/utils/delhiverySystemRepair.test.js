const assert = require("assert");
const { DELHIVERY_SHIP_FLOW_VERSION } = require("../services/delhivery/delhiveryShipFlowVersion");

assert.ok(DELHIVERY_SHIP_FLOW_VERSION.includes("simplified"));

const paths = [
  "../utils/assignDelhiveryCodOrders.js",
  "../services/delhivery/manifestDelhiveryCodOrder.js",
  "../utils/assignOrdersWithCourierRouting.js",
  "../controllers/assignAWBControllers/assignAwbExternal.controllers.js",
];

for (const rel of paths) {
  const source = require("fs").readFileSync(
    require("path").join(__dirname, rel),
    "utf8"
  );
  assert.ok(
    !source.includes("Delhivery AWBs are still reserved"),
    `${rel} must not contain legacy reserved block message`
  );
}

const assignSource = require("fs").readFileSync(
  require("path").join(__dirname, "../utils/assignDelhiveryCodOrders.js"),
  "utf8"
);
const postFailIdx = assignSource.indexOf("if (!manifestResult.success)");
const debitCallIdx = assignSource.indexOf("await debitForOrder");
assert.ok(
  postFailIdx > 0 &&
    debitCallIdx > postFailIdx &&
    debitCallIdx > assignSource.indexOf("manifestDelhiveryCodOrder"),
  "wallet debit must run only after manifest success"
);
assert.ok(assignSource.includes("cleanupLegacyDelhiveryStateForOrder"));
assert.ok(assignSource.includes("formatDelhiveryUserError"));

console.log("delhiverySystemRepair.test.js: all assertions passed");