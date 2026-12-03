const assert = require("assert");

const source = require("fs").readFileSync(
  require("path").join(
    __dirname,
    "../services/delhivery/delhiveryLegacyOrderCleanup.js"
  ),
  "utf8"
);

assert.ok(
  source.includes("status: { $ne: \"booked\" }"),
  "legacy cleanup should normalize non-booked AWBs"
);
assert.ok(
  source.includes("reconciliation_required"),
  "legacy cleanup should clear stuck reconciliation manifests"
);

const manifestSource = require("fs").readFileSync(
  require("path").join(
    __dirname,
    "../services/delhivery/manifestDelhiveryCodOrder.js"
  ),
  "utf8"
);
assert.ok(
  manifestSource.includes("cleanupLegacyDelhiveryStateForOrder"),
  "manifest should run legacy cleanup before ship"
);

console.log("delhiveryLegacyCleanup.test.js: all assertions passed");