const DelhiveryAwb = require("../../models/delhiveryAwb.model");
const DelhiveryShipmentManifest = require("../../models/delhiveryShipmentManifest.model");
const Order = require("../../models/upload/order.model");
const Shipping = require("../../models/upload/shipping.model");
const WalletTransaction = require("../../models/walletTransaction.model");
const { cleanupLegacyDelhiveryStateForOrder } = require("./delhiveryLegacyOrderCleanup");
const {
  buildTerminalFailureManifestPatch,
  LEGACY_UNVERIFIED_STATUSES,
} = require("./delhiveryManifestRetryState");
const { reverseDelhiveryShipmentDebitIfNeeded } = require("../../utils/delhiveryWalletReconciliation");

const LEGACY_AWB_STATUSES = ["reserved", "assigned", "used", "failed"];
const STUCK_MANIFEST_STATUSES = [
  "reconciliation_required",
  "uncertain",
  "running",
];

const summarizeDelhiveryHealth = async () => {
  const [
    legacyAwbs,
    stuckManifests,
    runningManifests,
    claimedAvailable,
  ] = await Promise.all([
    DelhiveryAwb.countDocuments({ status: { $nin: ["available", "booked"] } }),
    DelhiveryShipmentManifest.countDocuments({
      manifestStatus: { $in: ["reconciliation_required", "uncertain"] },
    }),
    DelhiveryShipmentManifest.countDocuments({ manifestStatus: "running" }),
    DelhiveryAwb.countDocuments({
      status: "available",
      assignedOrder: { $ne: null },
    }),
  ]);

  return {
    legacyAwbs,
    stuckManifests,
    runningManifests,
    claimedAvailable,
    needsRepair: legacyAwbs + stuckManifests > 0 || claimedAvailable > 0,
  };
};

const repairLegacyAwbPool = async () => {
  const legacyRows = await DelhiveryAwb.find({
    status: { $in: LEGACY_AWB_STATUSES },
  })
    .select("_id awbNumber status assignedOrder")
    .lean();

  let released = 0;
  let booked = 0;

  for (const row of legacyRows) {
    if (!row.assignedOrder) {
      await DelhiveryAwb.updateOne(
        { _id: row._id },
        { $set: { status: "available" }, $unset: { assignedOrder: "" } }
      );
      released += 1;
      continue;
    }

    const shipping = await Shipping.findOne({
      orderId: row.assignedOrder,
      courierName: "Delhivery",
      delhiveryManifestStatus: "success",
      awbNumber: row.awbNumber,
    }).lean();

    if (shipping) {
      await DelhiveryAwb.updateOne(
        { _id: row._id },
        { $set: { status: "booked", assignedOrder: row.assignedOrder } }
      );
      booked += 1;
    } else {
      await DelhiveryAwb.updateOne(
        { _id: row._id },
        { $set: { status: "available" }, $unset: { assignedOrder: "" } }
      );
      released += 1;
    }
  }

  const orphanClaims = await DelhiveryAwb.updateMany(
    {
      status: "available",
      assignedOrder: { $ne: null },
    },
    { $unset: { assignedOrder: "" } }
  );

  return {
    legacyProcessed: legacyRows.length,
    released,
    booked,
    orphanClaimsCleared: orphanClaims.modifiedCount || 0,
  };
};

const repairStuckManifests = async () => {
  const manifests = await DelhiveryShipmentManifest.find({
    manifestStatus: { $in: STUCK_MANIFEST_STATUSES },
  })
    .select("_id orderId manifestStatus lockExpiresAt")
    .limit(5000)
    .lean();

  let repaired = 0;
  let promotedSuccess = 0;
  let promotedFailed = 0;

  for (const manifest of manifests) {
    const result = await cleanupLegacyDelhiveryStateForOrder(manifest.orderId);
    if (result.cleaned) {
      repaired += 1;
      if (result.manifestStatus === "success") promotedSuccess += 1;
      if (result.manifestStatus === "failed") promotedFailed += 1;
    }
  }

  const expiredRunning = await DelhiveryShipmentManifest.find({
    manifestStatus: "running",
    lockExpiresAt: { $lt: new Date() },
  })
    .select("_id orderId")
    .lean();

  for (const row of expiredRunning) {
    await cleanupLegacyDelhiveryStateForOrder(row.orderId);
    repaired += 1;
    promotedFailed += 1;
  }

  const leftoverRunning = await DelhiveryShipmentManifest.updateMany(
    {
      manifestStatus: "running",
      lockExpiresAt: { $lt: new Date(Date.now() - 60_000) },
    },
    {
      $set: buildTerminalFailureManifestPatch(
        "Previous shipment attempt timed out. Safe to retry."
      ),
    }
  );

  return {
    stuckFound: manifests.length,
    repaired,
    promotedSuccess,
    promotedFailed,
    forceFailedRunning: leftoverRunning.modifiedCount || 0,
  };
};

const repairIncorrectDelhiveryWalletDebits = async () => {
  const debitOrders = await WalletTransaction.find({
    referenceType: "order",
    type: "debit",
  })
    .select("referenceId companyID")
    .limit(10000)
    .lean();

  let refunded = 0;
  let skipped = 0;

  for (const debit of debitOrders) {
    if (!debit.referenceId) {
      skipped += 1;
      continue;
    }
    const shipping = await Shipping.findOne({
      orderId: debit.referenceId,
      courierName: "Delhivery",
      delhiveryManifestStatus: "success",
    }).lean();
    if (shipping?.awbNumber) {
      skipped += 1;
      continue;
    }

    const order = await Order.findById(debit.referenceId)
      .select("companyID externalOrderId")
      .lean();
    if (!order) {
      skipped += 1;
      continue;
    }

    const courier = String(debit.meta?.courier || "").toLowerCase();
    const phase = String(debit.meta?.phase || "");
    const isDelhiveryDebit =
      courier === "delhivery" || phase === "pre_manifest";
    if (!isDelhiveryDebit) {
      skipped += 1;
      continue;
    }

    const result = await reverseDelhiveryShipmentDebitIfNeeded({
      orderId: debit.referenceId,
      companyID: order.companyID,
      externalOrderId: order.externalOrderId,
    });
    if (result.success && !result.skipped && !result.duplicate) {
      refunded += 1;
    } else {
      skipped += 1;
    }
  }

  return { debitsScanned: debitOrders.length, refunded, skipped };
};

const runDelhiverySystemRepair = async ({ dryRun = false } = {}) => {
  const before = await summarizeDelhiveryHealth();
  if (dryRun) {
    return { dryRun: true, before };
  }

  const awb = await repairLegacyAwbPool();
  const manifests = await repairStuckManifests();
  const wallet = await repairIncorrectDelhiveryWalletDebits();
  const after = await summarizeDelhiveryHealth();

  return { before, awb, manifests, wallet, after };
};

module.exports = {
  summarizeDelhiveryHealth,
  runDelhiverySystemRepair,
  repairLegacyAwbPool,
  repairStuckManifests,
  repairIncorrectDelhiveryWalletDebits,
};