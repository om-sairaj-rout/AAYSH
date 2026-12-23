const assert = require("assert");
const {
  applyReversePickupListStatusFilter,
} = require("./reversePickupStatusFilter");

const filter = {};
applyReversePickupListStatusFilter(filter, "ALL");
assert.deepStrictEqual(filter, {});

const f2 = {};
applyReversePickupListStatusFilter(f2, "awb_assigned");
assert.strictEqual(f2.status, "awb_assigned");

const f3 = {};
applyReversePickupListStatusFilter(f3, "ship:RTO");
assert.strictEqual(f3.syncedShippingStatus, "RTO");

const f4 = {};
applyReversePickupListStatusFilter(f4, "pickup:Scheduled");
assert.strictEqual(f4.syncedPickupStatus, "Scheduled");

console.log("reversePickupStatusFilter.test.js: all assertions passed");