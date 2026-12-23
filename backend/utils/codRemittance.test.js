const assert = require("assert");
const {
  buildTabFilter,
  buildCodSettlementSyncUpdate,
} = require("../services/codRemittance/syncCodSettlements");
const {
  parseAmount,
  isSampleAwbRow,
} = require("../services/codRemittance/parseDelhiveryCodExcel");
const { getManualTransitionOptions } = require("../services/codRemittance/manualCodRemittanceTransitions");
const { maskAccountNumber } = require("../services/codRemittance/bankAccountMask");
const {
  resolveCodRemittanceDisplayStatus,
} = require("../services/codRemittance/codRemittanceDisplayStatus");
const {
  isSettlementEligibleForPayout,
  isDeliveredCodSettlement,
  isExplicitlyNonDeliveredShippingStatus,
} = require("../services/codRemittance/payoutEligibility");
const {
  isRazorpayXWebhookSecretConfigured,
} = require("../config/razorpayXConfig");

assert.deepStrictEqual(buildTabFilter("courier_pending"), {
  courierSettlementStatus: "courier_pending",
});

assert.deepStrictEqual(buildTabFilter("ready_for_payout"), {
  courierSettlementStatus: "verified",
  clientRemittanceStatus: "ready_for_payout",
  lockedForPayout: false,
});

assert.strictEqual(parseAmount("1,234.50"), 1234.5);
assert.strictEqual(maskAccountNumber("1234567890").endsWith("7890"), true);

const syncUpdate = buildCodSettlementSyncUpdate({
  order: {
    _id: "507f1f77bcf86cd799439011",
    companyID: "ACME01",
    externalOrderId: "ORD-1",
  },
  ship: {
    _id: "507f1f77bcf86cd799439012",
    awbNumber: "AWB123",
    courierName: "Delhivery",
    shippingStatus: "Delivered",
    deliveredAt: new Date("2026-01-01"),
  },
  companyName: "Acme",
  codAmount: 500,
});

const insertKeys = Object.keys(syncUpdate.$setOnInsert);
const setKeys = Object.keys(syncUpdate.$set);
const overlap = insertKeys.filter((key) => setKeys.includes(key));
assert.strictEqual(
  overlap.length,
  0,
  `CodSettlement sync update must not overlap $set and $setOnInsert: ${overlap.join(", ")}`
);
assert.strictEqual(syncUpdate.$setOnInsert.courierSettlementStatus, "courier_pending");
assert.strictEqual(syncUpdate.$set.externalOrderId, "ORD-1");
assert.strictEqual(syncUpdate.$set.codAmount, 500);

assert.strictEqual(
  resolveCodRemittanceDisplayStatus({
    courierSettlementStatus: "verified",
    clientRemittanceStatus: "ready_for_payout",
  }),
  "ready_for_payout"
);
assert.strictEqual(
  resolveCodRemittanceDisplayStatus({
    courierSettlementStatus: "verified",
    clientRemittanceStatus: "ready_for_payout",
    lockedForPayout: false,
    clientRemittanceRecordStatus: "failed",
  }),
  "ready_for_payout",
  "unlocked ready_for_payout must not inherit stale failed remittance record"
);
assert.ok(
  getManualTransitionOptions(
    {
      courierSettlementStatus: "verified",
      clientRemittanceStatus: "ready_for_payout",
      lockedForPayout: false,
    },
    "failed"
  ).some((o) => o.action === "mark_manual_remitted"),
  "stale failed remittance must still offer manual Remitted"
);
assert.strictEqual(
  resolveCodRemittanceDisplayStatus({
    courierSettlementStatus: "disputed",
    clientRemittanceStatus: "pending_remittance",
  }),
  "disputed"
);
assert.strictEqual(
  isSettlementEligibleForPayout(
    {
      courierSettlementStatus: "courier_pending",
      clientRemittanceStatus: "ready_for_payout",
      lockedForPayout: false,
      shippingStatus: "Delivered",
      codAmount: 100,
    },
    { bankVerified: true }
  ).reason,
  "Courier payment not confirmed."
);

assert.strictEqual(isDeliveredCodSettlement({ shippingStatus: "Delivered" }), true);
assert.strictEqual(
  isDeliveredCodSettlement({
    shippingStatus: "RTO",
    deliveredAt: new Date("2026-01-01"),
  }),
  false
);
assert.strictEqual(
  isDeliveredCodSettlement({
    shippingStatus: "Cancelled",
    deliveredAt: new Date("2026-01-01"),
  }),
  false
);
assert.strictEqual(
  isDeliveredCodSettlement({
    shippingStatus: "In Transit",
    deliveredAt: new Date("2026-01-01"),
  }),
  false
);
assert.strictEqual(
  isDeliveredCodSettlement({
    shippingStatus: "",
    deliveredAt: new Date("2026-01-01"),
    shippingId: "507f1f77bcf86cd799439099",
  }),
  false
);
assert.strictEqual(
  isDeliveredCodSettlement({
    shippingStatus: "",
    deliveredAt: new Date("2026-01-01"),
    shippingId: null,
  }),
  true
);
assert.strictEqual(isExplicitlyNonDeliveredShippingStatus("Returned"), true);
assert.strictEqual(isExplicitlyNonDeliveredShippingStatus("Delivered"), false);

assert.strictEqual(typeof isRazorpayXWebhookSecretConfigured(), "boolean");
assert.strictEqual(isSampleAwbRow("SAMPLE-AWB-1"), true);
assert.strictEqual(isSampleAwbRow("AWB123"), false);
const courierPendingOptions = getManualTransitionOptions({
  courierSettlementStatus: "courier_pending",
  clientRemittanceStatus: "pending_remittance",
  lockedForPayout: false,
});
assert.ok(courierPendingOptions.some((o) => o.action === "confirm_courier_payment"));
assert.ok(
  courierPendingOptions.some((o) => o.action === "mark_manual_remitted"),
  "courier_pending should offer manual Remitted"
);
assert.deepStrictEqual(
  courierPendingOptions.map((o) => o.action),
  ["confirm_courier_payment", "mark_manual_remitted", "mark_disputed"]
);
assert.strictEqual(
  getManualTransitionOptions({
    courierSettlementStatus: "verified",
    clientRemittanceStatus: "processing",
    lockedForPayout: true,
  }).length,
  0
);

const readyPayoutOptions = getManualTransitionOptions({
  courierSettlementStatus: "verified",
  clientRemittanceStatus: "ready_for_payout",
  lockedForPayout: false,
});
assert.ok(
  readyPayoutOptions.some((o) => o.action === "mark_manual_remitted"),
  "ready_for_payout should offer manual Remitted"
);

console.log("codRemittance.test.js: all assertions passed");