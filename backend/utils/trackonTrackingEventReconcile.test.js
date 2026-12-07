const assert = require("assert");
const {
  planTrackonEventReconciliation,
  unknownTrackonPlaceholderRemarks,
  parseUnknownTrackonPlaceholder,
} = require("../services/trackon/trackonTrackingEventReconcile");

const eventTime = new Date("2026-12-05T05:44:00.000Z");
const location = "PKLH-PANCHKULA BRANCH, HARYANA";
const remarks = "OUT FOR DELIVERY";

const placeholderRow = {
  _id: "ph1",
  status: "In Transit",
  location,
  remarks: unknownTrackonPlaceholderRemarks("DRFG", remarks),
  eventTime,
  createdAt: new Date("2026-12-05T06:10:25.936Z"),
};

const duplicateCanonicalRow = {
  _id: "can1",
  status: "Out For Delivery",
  location,
  remarks,
  eventTime,
  createdAt: new Date("2026-12-05T06:12:00.000Z"),
};

const plan = planTrackonEventReconciliation(
  [placeholderRow, duplicateCanonicalRow],
  {
    trackingCode: "DRFG",
    eventTime,
    location,
    correctStatus: "Out For Delivery",
    correctRemarks: remarks,
  }
);

assert.deepStrictEqual(plan.updateIds, ["ph1"]);
assert.deepStrictEqual(plan.deleteIds, ["can1"]);
assert.strictEqual(plan.skipCreate, true);

const afterReconcileRows = [
  {
    _id: "ph1",
    status: "Out For Delivery",
    location,
    remarks,
    eventTime,
    createdAt: placeholderRow.createdAt,
  },
];

const idempotent = planTrackonEventReconciliation(afterReconcileRows, {
  trackingCode: "DRFG",
  eventTime,
  location,
  correctStatus: "Out For Delivery",
  correctRemarks: remarks,
});
assert.strictEqual(idempotent.skipCreate, true);
assert.strictEqual(idempotent.updateIds.length, 0);
assert.strictEqual(idempotent.deleteIds.length, 0);

const separateLegit = planTrackonEventReconciliation(
  [
    placeholderRow,
    {
      _id: "other",
      status: "In Transit",
      location: "OTHER HUB",
      remarks: "IN TRANSIT TO PANCHKULA BRANCH",
      eventTime: new Date("2026-12-04T12:17:00.000Z"),
      createdAt: new Date("2026-12-04T12:50:00.000Z"),
    },
  ],
  {
    trackingCode: "DRFG",
    eventTime,
    location,
    correctStatus: "Out For Delivery",
    correctRemarks: remarks,
  }
);
assert.deepStrictEqual(separateLegit.updateIds, ["ph1"]);
assert.strictEqual(separateLegit.deleteIds.length, 0);

assert.strictEqual(
  parseUnknownTrackonPlaceholder("[DRFG] OUT FOR DELIVERY").trackingCode,
  "DRFG"
);

console.log("trackonTrackingEventReconcile.test.js: all assertions passed");