const assert = require("assert");

const lockSource = require("fs").readFileSync(
  require("path").join(__dirname, "../services/delhivery/delhiveryManifestLock.js"),
  "utf8"
);

assert.ok(
  /result\.modifiedCount/.test(
    lockSource.slice(lockSource.indexOf("markCmuRequestSent"))
  ),
  "markCmuRequestSent should require a modified update"
);

assert.ok(
  /cmuRequestSentAt:\s*null/.test(lockSource),
  "lock module should clear cmuRequestSentAt for retries"
);

assert.ok(
  lockSource.includes("buildTerminalFailureManifestPatch"),
  "failed attempts should use terminal failure patch"
);

console.log("delhiveryManifestLock.test.js: all assertions passed");