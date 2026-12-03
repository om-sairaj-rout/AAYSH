const crypto = require("crypto");
const DelhiveryShipmentManifest = require("../../models/delhiveryShipmentManifest.model");
const { releaseClaimedDelhiveryAwbsForOrder } = require("./delhiveryAwbAssignment");
const { verifyDelhiveryWaybillsExist } = require("./delhiveryCmuOutcomeVerify");
const {
  buildTerminalFailureManifestPatch,
  LEGACY_UNVERIFIED_STATUSES,
  isSafeToResetManifestFields,
} = require("./delhiveryManifestRetryState");

/** In-flight manifest window */
const LOCK_TTL_MS = 5 * 60 * 1000;

const LOCK_LOST_MESSAGE = "Lost manifestation lock.";

const throwLockLost = () => {
  const err = new Error(LOCK_LOST_MESSAGE);
  err.code = "LOCK_LOST";
  throw err;
};

const assertLockOwnerUpdate = (result) => {
  if (!result?.modifiedCount) {
    throwLockLost();
  }
  return result;
};

const collectAttemptWaybills = (manifest) => {
  const fromSnapshot = manifest?.requestSnapshot?.attemptWaybills;
  if (Array.isArray(fromSnapshot) && fromSnapshot.length) {
    return fromSnapshot.map((w) => String(w).trim()).filter(Boolean);
  }
  const list = [manifest?.masterAwb, ...(manifest?.childAwbs || [])]
    .map((w) => String(w || "").trim())
    .filter(Boolean);
  return [...new Set(list)];
};

/**
 * When legacy manifest is uncertain, confirm Delhivery outcome before allowing reset/retry.
 */
const establishLegacyManifestOutcome = async (existing) => {
  if (!existing || !LEGACY_UNVERIFIED_STATUSES.has(existing.manifestStatus)) {
    return existing;
  }

  const waybills = collectAttemptWaybills(existing);
  if (!waybills.length) {
    await DelhiveryShipmentManifest.updateOne(
      { _id: existing._id },
      { $set: buildTerminalFailureManifestPatch("Prior attempt incomplete. Safe to retry.") }
    );
    return DelhiveryShipmentManifest.findById(existing._id).lean();
  }

  const verify = await verifyDelhiveryWaybillsExist(waybills);
  if (!verify.ok || verify.uncertain) {
    return existing;
  }

  if (verify.allExist) {
    await DelhiveryShipmentManifest.updateOne(
      { _id: existing._id },
      {
        $set: {
          manifestStatus: "success",
          masterAwb: waybills[0],
          childAwbs: waybills.slice(1),
          lastError: "",
          lockOwnerToken: "",
          lockExpiresAt: null,
          cmuRequestSentAt: null,
        },
      }
    );
    return DelhiveryShipmentManifest.findById(existing._id).lean();
  }

  await releaseClaimedDelhiveryAwbsForOrder(existing.orderId);
  await DelhiveryShipmentManifest.updateOne(
    { _id: existing._id },
    {
      $set: buildTerminalFailureManifestPatch(
        "Previous Delhivery attempt did not create a shipment. Safe to retry."
      ),
    }
  );
  return DelhiveryShipmentManifest.findById(existing._id).lean();
};

const clearExpiredRunningManifest = async (existing) => {
  if (!existing || existing.manifestStatus !== "running") {
    return existing;
  }
  const expiresAt = existing.lockExpiresAt
    ? new Date(existing.lockExpiresAt).getTime()
    : 0;
  if (expiresAt && Date.now() < expiresAt) {
    return existing;
  }

  const waybills = collectAttemptWaybills(existing);
  if (waybills.length) {
    const verify = await verifyDelhiveryWaybillsExist(waybills);
    if (verify.ok && verify.allExist) {
      await DelhiveryShipmentManifest.updateOne(
        {
          _id: existing._id,
          manifestStatus: "running",
          lockOwnerToken: existing.lockOwnerToken,
        },
        {
          $set: {
            manifestStatus: "success",
            masterAwb: waybills[0],
            childAwbs: waybills.slice(1),
            lastError: "",
            lockOwnerToken: "",
            lockExpiresAt: null,
            cmuRequestSentAt: null,
          },
        }
      );
      return DelhiveryShipmentManifest.findById(existing._id).lean();
    }
    if (verify.ok && verify.noneExist) {
      await releaseClaimedDelhiveryAwbsForOrder(existing.orderId);
    }
  } else {
    await releaseClaimedDelhiveryAwbsForOrder(existing.orderId);
  }

  await DelhiveryShipmentManifest.updateOne(
    {
      _id: existing._id,
      manifestStatus: "running",
      lockOwnerToken: existing.lockOwnerToken,
    },
    {
      $set: buildTerminalFailureManifestPatch(
        "Previous shipment attempt timed out. Safe to retry."
      ),
    }
  );

  return DelhiveryShipmentManifest.findById(existing._id).lean();
};

const runningAttemptResetFields = {
  lastError: "",
  cmuRequestSentAt: null,
  masterAwb: "",
  childAwbs: [],
  reconciliationRequired: false,
  walletReconciliationRequired: false,
  walletDebitedBeforeManifest: false,
};

const acquireManifestLock = async (orderId, companyID, externalOrderId) => {
  let existing = await DelhiveryShipmentManifest.findOne({ orderId }).lean();

  if (existing?.manifestStatus === "success") {
    return {
      locked: false,
      duplicate: true,
      manifest: existing,
      awbNumber: existing.masterAwb,
    };
  }

  if (existing?.manifestStatus === "running") {
    existing = await clearExpiredRunningManifest(existing);
    if (existing?.manifestStatus === "running") {
      return {
        locked: false,
        duplicate: true,
        inProgress: true,
        message:
          "Delhivery is still processing this shipment. Please try again in a moment.",
        manifest: existing,
      };
    }
    if (existing?.manifestStatus === "success") {
      return {
        locked: false,
        duplicate: true,
        manifest: existing,
        awbNumber: existing.masterAwb,
      };
    }
  }

  if (existing && LEGACY_UNVERIFIED_STATUSES.has(existing.manifestStatus)) {
    existing = await establishLegacyManifestOutcome(existing);
    if (existing?.manifestStatus === "success") {
      return {
        locked: false,
        duplicate: true,
        manifest: existing,
        awbNumber: existing.masterAwb,
      };
    }
    if (existing?.manifestStatus === "running") {
      existing = await clearExpiredRunningManifest(existing);
      if (existing?.manifestStatus === "running") {
        return {
          locked: false,
          duplicate: true,
          inProgress: true,
          message:
            "Delhivery is still verifying the last attempt. Please try again shortly.",
          manifest: existing,
        };
      }
    }
  }

  if (existing && !isSafeToResetManifestFields(existing.manifestStatus)) {
    return {
      locked: false,
      duplicate: true,
      inProgress: true,
      manifest: existing,
    };
  }

  const lockOwnerToken = crypto.randomBytes(16).toString("hex");
  const lockExpiresAt = new Date(Date.now() + LOCK_TTL_MS);

  const manifest = await DelhiveryShipmentManifest.findOneAndUpdate(
    {
      orderId,
      manifestStatus: { $nin: ["success", "running"] },
    },
    {
      $set: {
        orderId,
        companyID,
        externalOrderId,
        manifestStatus: "running",
        lockOwnerToken,
        lockExpiresAt,
        ...runningAttemptResetFields,
      },
      $unset: {
        delhiveryResponse: "",
        manifestedAt: "",
      },
      $setOnInsert: {
        shipmentType: "SPS",
      },
    },
    { upsert: true, new: true }
  );

  if (!manifest || manifest.lockOwnerToken !== lockOwnerToken) {
    return {
      locked: false,
      duplicate: true,
      inProgress: true,
    };
  }

  return { locked: true, manifest, lockOwnerToken };
};

const updateManifestWithLock = async (manifestId, lockOwnerToken, patch) => {
  if (!manifestId || !lockOwnerToken) throwLockLost();
  const result = await DelhiveryShipmentManifest.updateOne(
    { _id: manifestId, lockOwnerToken, manifestStatus: "running" },
    { $set: patch }
  );
  return assertLockOwnerUpdate(result);
};

const finalizeManifestWithLock = async (
  manifestId,
  lockOwnerToken,
  patch,
  allowedFrom = ["running"],
  { strict = true } = {}
) => {
  const result = await DelhiveryShipmentManifest.updateOne(
    {
      _id: manifestId,
      lockOwnerToken,
      manifestStatus: { $in: allowedFrom },
    },
    {
      $set: {
        ...patch,
        lockOwnerToken: "",
        lockExpiresAt: null,
      },
    }
  );
  if (strict) return assertLockOwnerUpdate(result);
  return result;
};

const markCmuRequestSent = async (manifestId, lockOwnerToken) => {
  const result = await DelhiveryShipmentManifest.updateOne(
    {
      _id: manifestId,
      lockOwnerToken,
      manifestStatus: "running",
    },
    { $set: { cmuRequestSentAt: new Date() } }
  );
  return Boolean(result.modifiedCount);
};

/** @deprecated Admin reconcile removed; kept for legacy controller strings */
const RECONCILIATION_MESSAGE =
  "A prior Delhivery request may have created a shipment. Verify before retry.";

module.exports = {
  LOCK_TTL_MS,
  RECONCILIATION_MESSAGE,
  LOCK_LOST_MESSAGE,
  acquireManifestLock,
  updateManifestWithLock,
  finalizeManifestWithLock,
  markCmuRequestSent,
  assertLockOwnerUpdate,
  collectAttemptWaybills,
  establishLegacyManifestOutcome,
  clearExpiredRunningManifest,
};