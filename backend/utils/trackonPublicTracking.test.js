const assert = require("assert");
const {
  buildTrackingRowsFromTrackonEvents,
  statusForTrackonEvent,
} = require("./trackonPublicTracking");
const { parseTrackonTrackingPayload } = require("../services/trackon/trackonTrackParse");

const sample = parseTrackonTrackingPayload({
  summaryTrack: null,
  CustomersummaryTrack: {
    AWBNO: "100475098683",
    TRACKING_CODE: "DDUB",
    CURRENT_STATUS: "DELIVERED",
    CURRENT_CITY: "NOIDA",
    EVENTDATE: "22/11/2026",
    EVENTTIME: "14:00",
  },
  lstDetails: [
    {
      TRACKING_CODE: "FMDT",
      CURRENT_STATUS: "S/MENT PICKED UP",
      CURRENT_CITY: "MUMBAI",
      EVENTDATE: "14/11/2026",
      EVENTTIME: "10:00",
    },
    {
      TRACKING_CODE: "DDUB",
      CURRENT_STATUS: "DELIVERED",
      CURRENT_CITY: "NOIDA",
      EVENTDATE: "22/11/2026",
      EVENTTIME: "14:00",
    },
  ],
});

const rows = buildTrackingRowsFromTrackonEvents(sample.events);
assert.strictEqual(rows.length, 2);
assert.strictEqual(rows[0].status, "Shipped");
assert.strictEqual(rows[1].status, "Delivered");
assert.strictEqual(rows[1].location, "NOIDA");

assert.strictEqual(statusForTrackonEvent({ trackingCode: "DRSG" }), "Out For Delivery");
assert.strictEqual(statusForTrackonEvent({ trackingCode: "DRFG" }), "Out For Delivery");

const ofdDrfg = parseTrackonTrackingPayload({
  summaryTrack: null,
  CustomersummaryTrack: {
    AWBNO: "100475083696",
    TRACKING_CODE: "DRFG",
    CURRENT_STATUS: "OUT FOR DELIVERY",
    CURRENT_CITY: "PKLH-PANCHKULA BRANCH, HARYANA",
    EVENTDATE: "05/12/2026",
    EVENTTIME: "11:14:00",
  },
  lstDetails: [
    {
      TRACKING_CODE: "CDOT",
      CURRENT_STATUS: "IN TRANSIT TO PANCHKULA BRANCH",
      CURRENT_CITY: "DELAP-DELHI NORTH SUPER HUB, DELHI",
      EVENTDATE: "04/12/2026",
      EVENTTIME: "17:47:37",
    },
    {
      TRACKING_CODE: "DRFG",
      CURRENT_STATUS: "OUT FOR DELIVERY",
      CURRENT_CITY: "PKLH-PANCHKULA BRANCH, HARYANA",
      EVENTDATE: "05/12/2026",
      EVENTTIME: "11:14:00",
    },
  ],
});
const ofdRows = buildTrackingRowsFromTrackonEvents(ofdDrfg.events);
assert.ok(
  ofdRows.some((row) => row.status === "Out For Delivery"),
  "public tracking rows show OFD for DRFG payload"
);

console.log("trackonPublicTracking.test.js: all assertions passed");