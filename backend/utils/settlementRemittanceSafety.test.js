const assert = require("assert");
const mongoose = require("mongoose");
const {
  evaluateSettlementRemittanceHistory,
} = require("../services/codRemittance/settlementRemittanceSafety");

const settlementId = new mongoose.Types.ObjectId();

assert.strictEqual(
  evaluateSettlementRemittanceHistory([], {
    _id: settlementId,
    clientRemittanceStatus: "ready_for_payout",
  }).allowed,
  true,
  "empty history should allow new payment"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "completed", remittanceId: "CR-1" }],
    { _id: settlementId, clientRemittanceStatus: "remitted" }
  ).code,
  "ALREADY_REMITTED"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "completed", remittanceId: "CR-1" }],
    { _id: settlementId, clientRemittanceStatus: "ready_for_payout" }
  ).code,
  "RECONCILIATION_CONFLICT",
  "completed remittance with unlocked ready settlement must block"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "processing", razorpayXStatus: "processing" }],
    { _id: settlementId, clientRemittanceStatus: "ready_for_payout", lockedForPayout: false }
  ).code,
  "PAYOUT_IN_FLIGHT",
  "processing payout blocks even if settlement unlocked"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "processing", razorpayXStatus: "uncertain" }],
    { _id: settlementId, clientRemittanceStatus: "processing" }
  ).code,
  "PAYOUT_IN_FLIGHT"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "failed", razorpayXStatus: "failed" }],
    { _id: settlementId, clientRemittanceStatus: "ready_for_payout" }
  ).allowed,
  true,
  "definitively failed payout should allow retry when no other blockers"
);

assert.strictEqual(
  evaluateSettlementRemittanceHistory(
    [{ status: "failed" }, { status: "processing" }],
    { _id: settlementId, clientRemittanceStatus: "ready_for_payout" }
  ).allowed,
  false
);

console.log("settlementRemittanceSafety.test.js: all assertions passed");