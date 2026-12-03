const DelhiveryAwb = require("../../models/delhiveryAwb.model");
const DelhiveryShipmentManifest = require("../../models/delhiveryShipmentManifest.model");
const Shipping = require("../../models/upload/shipping.model");
const {
  establishLegacyManifestOutcome,
  collectAttemptWaybills,
} = require("./delhiveryManifestLock");
const { releaseClaimedDelhiveryAwbsForOrder } = require("./delhiveryAwbAssignment");
const { verifyDelhiveryWaybillsExist } = require("./delhiveryCmuOutcomeVerify");
const {
  buildTerminalFailureManifestPatch,
  LEGACY_UNVERIFIED_STATUSES,
} = require("./delhiveryManifestRetryState");
const { isDefiniteCmuFailure } = require("./delhiveryUserFacingErrors");
const { formatDelhiveryUserError } = require("./delhiveryUserFacingErrors");

/**
 * Clears pre-simplification AWB rows (`reserved`, etc.) and stuck manifest states
 * so Ship can retry without manual reconciliation.
 */
const cleanupLegacyDelhiveryStateForOrder = async (orderId) => {
  if (!orderId) return { cleaned: false };

  const shipping = await Shipping.findOne({ orderId }).lean();
  const alreadyBooked =
    shipping?.delhiveryManifestStatus === "success" &&
    shipping?.courierName === "Delhivery" &&
    shipping?.awbNumber;

  let legacyReleased = 0;

  if (!alreadyBooked) {
    const legacyAwbs = await DelhiveryAwb.updateMany(
      {
        assignedOrder: orderId,
        status: { $ne: "booked" },
      },
      {
        $set: { status: "available" },
        $unset: { assignedOrder: "" },
      }
    );
    legacyReleased = legacyAwbs.modifiedCount || 0;
    if (legacyReleased > 0) {
      await releaseClaimedDelhiveryAwbsForOrder(orderId);
    }
  }

  let manifest = await DelhiveryShipmentManifest.findOne({ orderId }).lean();
  if (!manifest) {
    return { cleaned: legacyReleased > 0 };
  }

  if (manifest.manifestStatus === "success") {
    return { cleaned: true, manifest };
  }

  if (isDefiniteCmuFailure(manifest)) {
    await DelhiveryShipmentManifest.updateOne(
      { _id: manifest._id },
      {
        $set: buildTerminalFailureManifestPatch(
          formatDelhiveryUserError(manifest)
        ),
      }
    );
    return { cleaned: true, manifestStatus: "failed" };
  }

  if (LEGACY_UNVERIFIED_STATUSES.has(manifest.manifestStatus)) {
    manifest = await establishLegacyManifestOutcome(manifest);
    if (manifest?.manifestStatus === "failed" || manifest?.manifestStatus === "success") {
      return { cleaned: true, manifestStatus: manifest.manifestStatus };
    }
  }

  if (manifest.manifestStatus === "reconciliation_required") {
    const waybills = collectAttemptWaybills(manifest);
    if (waybills.length) {
      const verify = await verifyDelhiveryWaybillsExist(waybills);
      if (verify.ok && verify.allExist) {
        await DelhiveryShipmentManifest.updateOne(
          { _id: manifest._id },
          {
            $set: {
              manifestStatus: "success",
              masterAwb: waybills[0],
              childAwbs: waybills.slice(1),
              lastError: "",
              reconciliationRequired: false,
              lockOwnerToken: "",
              lockExpiresAt: null,
              cmuRequestSentAt: null,
            },
          }
        );
        return { cleaned: true, manifestStatus: "success" };
      }
      if (verify.ok && verify.noneExist) {
        await releaseClaimedDelhiveryAwbsForOrder(orderId);
        await DelhiveryShipmentManifest.updateOne(
          { _id: manifest._id },
          {
            $set: buildTerminalFailureManifestPatch(
              formatDelhiveryUserError(manifest)
            ),
          }
        );
        return { cleaned: true, manifestStatus: "failed" };
      }
    } else {
      await DelhiveryShipmentManifest.updateOne(
        { _id: manifest._id },
        {
          $set: buildTerminalFailureManifestPatch(
            "Previous Delhivery attempt did not complete. Safe to retry."
          ),
        }
      );
      return { cleaned: true, manifestStatus: "failed" };
    }
  }

  return { cleaned: false, manifestStatus: manifest.manifestStatus };
};

module.exports = { cleanupLegacyDelhiveryStateForOrder };