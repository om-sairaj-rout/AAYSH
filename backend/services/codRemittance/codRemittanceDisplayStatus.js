/**
 * Combined display status for admin/user UI (internal statuses unchanged).
 */
const DISPLAY_STATUSES = [
  "courier_pending",
  "ready_for_payout",
  "processing",
  "remitted",
  "failed",
  "reversed",
  "disputed",
];

const DISPLAY_META = {
  courier_pending: {
    label: "Courier Pending",
    color: "orange",
    tone: "bg-orange-50 text-orange-800 border-orange-200",
  },
  ready_for_payout: {
    label: "Ready for Payout",
    color: "blue",
    tone: "bg-blue-50 text-blue-800 border-blue-200",
  },
  processing: {
    label: "Processing",
    color: "purple",
    tone: "bg-purple-50 text-purple-800 border-purple-200",
  },
  remitted: {
    label: "Remitted",
    color: "green",
    tone: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  failed: {
    label: "Failed",
    color: "red",
    tone: "bg-red-50 text-red-800 border-red-200",
  },
  reversed: {
    label: "Reversed",
    color: "red",
    tone: "bg-red-50 text-red-900 border-red-300",
  },
  disputed: {
    label: "Disputed",
    color: "orange",
    tone: "bg-amber-50 text-amber-900 border-amber-300",
  },
};

const resolveCodRemittanceDisplayStatus = ({
  courierSettlementStatus,
  clientRemittanceStatus,
  lockedForPayout = false,
  clientRemittanceRecordStatus = null,
} = {}) => {
  const courier = String(courierSettlementStatus || "").trim();
  const client = String(clientRemittanceStatus || "").trim();

  if (courier === "disputed") return "disputed";
  if (client === "reversed" || clientRemittanceRecordStatus === "reversed") {
    return "reversed";
  }
  if (client === "remitted") return "remitted";
  if (client === "processing" || lockedForPayout) return "processing";
  // Settlement row is authoritative when unlocked and queued for payout (e.g. after RazorpayX rollback with a stale remittance record).
  if (courier === "verified" && client === "ready_for_payout" && !lockedForPayout) {
    return "ready_for_payout";
  }
  if (client === "failed" || courier === "failed" || clientRemittanceRecordStatus === "failed") {
    return "failed";
  }
  if (clientRemittanceRecordStatus === "processing") return "processing";
  if (clientRemittanceRecordStatus === "completed") return "remitted";
  if (courier === "verified" && client === "ready_for_payout") {
    return "ready_for_payout";
  }
  return "courier_pending";
};

const buildTabFilterForDisplayStatus = (displayStatus) => {
  switch (displayStatus) {
    case "courier_pending":
      return {
        courierSettlementStatus: { $in: ["courier_pending", "failed"] },
        clientRemittanceStatus: { $in: ["pending_remittance", "failed"] },
        $nor: [{ courierSettlementStatus: "disputed" }],
      };
    case "ready_for_payout":
      return {
        courierSettlementStatus: "verified",
        clientRemittanceStatus: "ready_for_payout",
      };
    case "processing":
      return {
        $or: [
          { clientRemittanceStatus: "processing" },
          { lockedForPayout: true, clientRemittanceStatus: { $ne: "remitted" } },
        ],
      };
    case "remitted":
      return { clientRemittanceStatus: "remitted" };
    case "failed":
      return {
        $or: [
          { clientRemittanceStatus: "failed" },
          { courierSettlementStatus: "failed" },
        ],
      };
    case "reversed":
      return { clientRemittanceStatus: "reversed" };
    case "disputed":
      return { courierSettlementStatus: "disputed" };
    default:
      return {};
  }
};

module.exports = {
  DISPLAY_STATUSES,
  DISPLAY_META,
  resolveCodRemittanceDisplayStatus,
  buildTabFilterForDisplayStatus,
};