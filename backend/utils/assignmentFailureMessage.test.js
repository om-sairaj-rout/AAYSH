const assert = require("assert");
const {
  resolveAssignmentFailureMessage,
} = require("./assignmentFailureMessage");

const trackonSvc =
  "TRACKON is not serviceable for this destination pincode and surface service type";
const walletMsg = "Insufficient wallet balance. Available: ₹100.00. Required: ₹150.00.";

assert.strictEqual(
  resolveAssignmentFailureMessage(
    [{ error: trackonSvc }],
    "No shipments could be assigned."
  ),
  trackonSvc,
  "single failure returns that error"
);

assert.strictEqual(
  resolveAssignmentFailureMessage(
    [
      { error: trackonSvc },
      { error: trackonSvc },
    ],
    "No shipments could be assigned."
  ),
  trackonSvc,
  "multiple failures same reason"
);

const mixed = resolveAssignmentFailureMessage(
  [{ error: trackonSvc }, { error: walletMsg }],
  "No shipments could be assigned."
);
assert.ok(mixed.includes("2 shipments could not be assigned"));
assert.ok(mixed.includes(trackonSvc));
assert.ok(mixed.includes(walletMsg));
assert.ok(mixed.includes("data[].error"));

assert.strictEqual(
  resolveAssignmentFailureMessage([{ awbNumber: "AWB1" }], "No shipments could be assigned."),
  "No shipments could be assigned.",
  "no errors uses fallback"
);

const { mergeAssignResults } = require("./assignOrdersWithCourierRouting");

const partial = mergeAssignResults(
  {
    success: true,
    message: "AWB assignment completed",
    data: [{ awbNumber: "T1" }],
    summary: { total: 1, success: 1, failed: 0 },
  },
  null
);
assert.strictEqual(partial.success, true);
assert.strictEqual(partial.message, "AWB assignment completed");

const allFailTrackon = mergeAssignResults(
  {
    success: false,
    data: [{ error: trackonSvc }],
    summary: { total: 1, success: 0, failed: 1 },
  },
  null
);
assert.strictEqual(allFailTrackon.message, trackonSvc);

const mixedRouting = mergeAssignResults(
  {
    success: false,
    data: [{ error: trackonSvc }],
    summary: { total: 1, success: 0, failed: 1 },
  },
  {
    success: false,
    data: [{ error: "Delhivery pickup location is not configured." }],
    summary: { total: 1, success: 0, failed: 1 },
  }
);
assert.ok(mixedRouting.message.includes("2 shipments could not be assigned"));

console.log("assignmentFailureMessage.test.js: all assertions passed");