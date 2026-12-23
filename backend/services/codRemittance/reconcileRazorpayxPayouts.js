const ClientRemittance = require("../../models/clientRemittance.model");
const { isRazorpayXEnabled, isRazorpayXConfigured } = require("../../config/razorpayXConfig");
const { razorpayXRequest } = require("../razorpayX/razorpayXHttp");
const { applyRazorpayXPayoutStatus } = require("../razorpayX/applyRazorpayXPayoutStatus");

const RECONCILE_INTERVAL_MS = Number(process.env.RAZORPAYX_RECONCILE_INTERVAL_MS) || 15 * 60 * 1000;
let reconcileTimer = null;
let reconcileInFlight = false;

const reconcilePendingRazorpayxPayoutsOnce = async () => {
  if (!isRazorpayXEnabled() || !isRazorpayXConfigured()) return { skipped: true };
  if (reconcileInFlight) return { skipped: true, reason: "in_flight" };
  reconcileInFlight = true;
  try {
    // Processing payouts plus completed (poll for late failures / reversals via Fetch Payout).
    const pending = await ClientRemittance.find({
      paymentMethod: "razorpayx_payout",
      razorpayXPayoutId: { $ne: "" },
      status: { $in: ["processing", "completed"] },
    })
      .sort({ updatedAt: 1 })
      .limit(50)
      .lean();

    let updated = 0;
    for (const remittance of pending) {
      const payoutRes = await razorpayXRequest({
        method: "GET",
        path: `/payouts/${remittance.razorpayXPayoutId}`,
      });
      if (!payoutRes.ok) continue;
      const payout = payoutRes.data || {};
      const result = await applyRazorpayXPayoutStatus({
        remittance,
        providerStatus: payout.status,
        utrNumber: payout.utr || "",
        failureReason: payout.failure_reason || "",
        paymentDate: payout.created_at ? new Date(payout.created_at * 1000) : null,
        source: "reconcile_job",
        rawPayload: payout,
      });
      if (result.updated) updated += 1;
    }
    return { updated, scanned: pending.length };
  } finally {
    reconcileInFlight = false;
  }
};

const startRazorpayxPayoutReconcileJob = () => {
  if (reconcileTimer) return;
  if (!isRazorpayXEnabled()) return;
  reconcileTimer = setInterval(() => {
    reconcilePendingRazorpayxPayoutsOnce().catch((err) => {
      console.error("[razorpayx-reconcile]", err.message);
    });
  }, RECONCILE_INTERVAL_MS);
};

module.exports = {
  reconcilePendingRazorpayxPayoutsOnce,
  startRazorpayxPayoutReconcileJob,
};