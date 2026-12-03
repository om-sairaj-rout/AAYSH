/** Manifest statuses that may start a new shipment attempt after field reset. */
const SAFE_RETRY_RESET_STATUSES = new Set([
  "failed",
  "idle",
]);

/** Legacy statuses that need verification before reset. */
const LEGACY_UNVERIFIED_STATUSES = new Set([
  "uncertain",
  "reconciliation_required",
]);

const fieldsThatBlockRetry = (manifest) => {
  if (!manifest) return [];
  const blockers = [];
  if (manifest.manifestStatus === "running") blockers.push("manifestStatus:running");
  if (manifest.manifestStatus === "success") blockers.push("manifestStatus:success");
  if (
    manifest.manifestStatus === "running" &&
    manifest.cmuRequestSentAt &&
    manifest.lockExpiresAt &&
    new Date(manifest.lockExpiresAt).getTime() > Date.now()
  ) {
    blockers.push("active running lock");
  }
  return blockers;
};

/**
 * Mongo patch applied when a shipment attempt ends in a confirmed failure (safe to retry later).
 */
const buildTerminalFailureManifestPatch = (lastError, extra = {}) => ({
  manifestStatus: "failed",
  lastError: String(lastError || "Delhivery shipment failed").slice(0, 500),
  lockOwnerToken: "",
  lockExpiresAt: null,
  cmuRequestSentAt: null,
  masterAwb: "",
  childAwbs: [],
  reconciliationRequired: false,
  walletReconciliationRequired: false,
  walletDebitedBeforeManifest: false,
  ...extra,
});

const isSafeToResetManifestFields = (manifestStatus) =>
  SAFE_RETRY_RESET_STATUSES.has(String(manifestStatus || "").toLowerCase()) ||
  String(manifestStatus || "").toLowerCase() === "failed";

module.exports = {
  SAFE_RETRY_RESET_STATUSES,
  LEGACY_UNVERIFIED_STATUSES,
  fieldsThatBlockRetry,
  buildTerminalFailureManifestPatch,
  isSafeToResetManifestFields,
};