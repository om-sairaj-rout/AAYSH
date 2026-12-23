const mongoose = require("mongoose");
const ClientRemittance = require("../../models/clientRemittance.model");

const UNRESOLVED_REMITTANCE_STATUSES = new Set(["processing"]);
const DEFINITIVE_FAILURE_STATUSES = new Set(["failed"]);
const TERMINAL_PAID_STATUSES = new Set(["completed"]);
const TERMINAL_REVERSED_STATUSES = new Set(["reversed"]);

const UNRESOLVED_RAZORPAYX_STATUSES = new Set([
  "queued",
  "pending",
  "processing",
  "submitted",
  "initiated",
  "created",
  "uncertain",
]);

const normalizeId = (value) => {
  if (!value) return null;
  if (value instanceof mongoose.Types.ObjectId) return value;
  try {
    return new mongoose.Types.ObjectId(String(value));
  } catch {
    return null;
  }
};

const listRemittancesForSettlement = async (settlementId, { session = null } = {}) => {
  const id = normalizeId(settlementId);
  if (!id) return [];
  let query = ClientRemittance.find({ codSettlementIds: id })
    .sort({ createdAt: -1 })
    .lean();
  if (session) query = query.session(session);
  return query;
};

/**
 * Pure classification for regression tests.
 */
const evaluateSettlementRemittanceHistory = (remittances, settlement = {}) => {
  const settlementId = String(settlement._id || "");
  const clientStatus = String(settlement.clientRemittanceStatus || "");
  const rows = Array.isArray(remittances) ? remittances : [];

  let hasCompleted = false;
  let hasProcessing = false;
  let hasReversed = false;
  let hasDefinitiveFailed = false;
  let hasUnresolvedProvider = false;

  for (const row of rows) {
    if (!row) continue;
    const status = String(row.status || "");
    const rx = String(row.razorpayXStatus || "").toLowerCase();

    if (TERMINAL_PAID_STATUSES.has(status)) {
      hasCompleted = true;
    }
    if (UNRESOLVED_REMITTANCE_STATUSES.has(status)) {
      hasProcessing = true;
    }
    if (TERMINAL_REVERSED_STATUSES.has(status)) {
      hasReversed = true;
    }
    if (DEFINITIVE_FAILURE_STATUSES.has(status)) {
      hasDefinitiveFailed = true;
    }
    if (
      UNRESOLVED_RAZORPAYX_STATUSES.has(rx) &&
      (status === "processing" || !TERMINAL_PAID_STATUSES.has(status))
    ) {
      hasUnresolvedProvider = true;
    }
  }

  if (hasCompleted) {
    if (clientStatus !== "remitted") {
      return {
        allowed: false,
        code: "RECONCILIATION_CONFLICT",
        message:
          "A completed client remittance exists for this settlement while the settlement is not marked remitted. Reconcile before retrying.",
      };
    }
    return {
      allowed: false,
      code: "ALREADY_REMITTED",
      message: "This settlement has already been paid (completed remittance on record).",
    };
  }

  if (hasReversed && clientStatus !== "reversed") {
    return {
      allowed: false,
      code: "RECONCILIATION_CONFLICT",
      message:
        "A reversed payout is linked to this settlement but the settlement status is inconsistent. Reconcile before retrying.",
    };
  }

  if (hasProcessing || hasUnresolvedProvider) {
    return {
      allowed: false,
      code: "PAYOUT_IN_FLIGHT",
      message:
        "A RazorpayX or manual payout is still processing or unresolved for this settlement.",
    };
  }

  if (hasReversed) {
    return {
      allowed: false,
      code: "PAYOUT_REVERSED",
      message: "This settlement has a reversed payout. Resolve or reconcile before a new payout.",
    };
  }

  return {
    allowed: true,
    code: "",
    message: "",
    hasDefinitiveFailed,
    settlementId,
  };
};

const assertSettlementSafeForNewPayment = async (settlement, { session = null, remittanceRecord = null } = {}) => {
  if (!settlement) {
    throw Object.assign(new Error("Settlement not found."), { code: "NOT_FOUND" });
  }

  const history = await listRemittancesForSettlement(settlement._id, { session });
  const byId = new Map(history.map((r) => [String(r._id), r]));
  if (remittanceRecord?._id && !byId.has(String(remittanceRecord._id))) {
    byId.set(String(remittanceRecord._id), remittanceRecord);
  }
  const merged = [...byId.values()];

  const verdict = evaluateSettlementRemittanceHistory(merged, settlement);
  if (!verdict.allowed) {
    throw Object.assign(new Error(verdict.message), { code: verdict.code || "CONFLICT" });
  }
  return { history: merged, ...verdict };
};

const shouldClearSettlementPayoutReference = (remittanceStatus, providerStatus = "") => {
  const mapped =
    remittanceStatus === "failed" ||
    ["failed", "rejected", "cancelled", "canceled"].includes(String(providerStatus).toLowerCase());
  return mapped;
};

module.exports = {
  listRemittancesForSettlement,
  evaluateSettlementRemittanceHistory,
  assertSettlementSafeForNewPayment,
  shouldClearSettlementPayoutReference,
  UNRESOLVED_REMITTANCE_STATUSES,
};