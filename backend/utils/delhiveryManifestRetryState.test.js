const assert = require("assert");
const {
  buildTerminalFailureManifestPatch,
  fieldsThatBlockRetry,
  isSafeToResetManifestFields,
} = require("../services/delhivery/delhiveryManifestRetryState");

const patch = buildTerminalFailureManifestPatch("Phone invalid");
assert.strictEqual(patch.manifestStatus, "failed");
assert.strictEqual(patch.cmuRequestSentAt, null);
assert.strictEqual(patch.masterAwb, "");
assert.strictEqual(patch.lockOwnerToken, "");

assert.strictEqual(isSafeToResetManifestFields("failed"), true);
assert.strictEqual(isSafeToResetManifestFields("idle"), true);
assert.strictEqual(isSafeToResetManifestFields("uncertain"), false);

const runningBlockers = fieldsThatBlockRetry({
  manifestStatus: "running",
  lockExpiresAt: new Date(Date.now() + 60_000),
  cmuRequestSentAt: new Date(),
});
assert.ok(runningBlockers.some((b) => b.includes("running")));

const failedBlockers = fieldsThatBlockRetry({ manifestStatus: "failed" });
assert.strictEqual(failedBlockers.length, 0);

console.log("delhiveryManifestRetryState.test.js: all assertions passed");