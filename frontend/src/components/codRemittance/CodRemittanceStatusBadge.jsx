const STATUS_STYLES = {
  courier_pending: {
    label: "Courier Pending",
    className: "bg-orange-50 text-orange-800 border-orange-200",
    icon: "◷",
  },
  ready_for_payout: {
    label: "Ready for Payout",
    className: "bg-blue-50 text-blue-800 border-blue-200",
    icon: "✓",
  },
  processing: {
    label: "Processing",
    className: "bg-purple-50 text-purple-800 border-purple-200",
    icon: "↻",
  },
  remitted: {
    label: "Remitted",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    icon: "✓",
  },
  failed: {
    label: "Failed",
    className: "bg-red-50 text-red-800 border-red-200",
    icon: "✕",
  },
  reversed: {
    label: "Reversed",
    className: "bg-red-50 text-red-900 border-red-300",
    icon: "↶",
  },
  disputed: {
    label: "Disputed",
    className: "bg-red-50 text-red-900 border-red-300",
    icon: "!",
  },
};

const CodRemittanceStatusBadge = ({ status, title }) => {
  const key = STATUS_STYLES[status] ? status : "courier_pending";
  const meta = STATUS_STYLES[key];
  return (
    <span
      title={title || meta.label}
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold leading-tight whitespace-nowrap ${meta.className}`}
    >
      <span className="opacity-80" aria-hidden>
        {meta.icon}
      </span>
      {meta.label}
    </span>
  );
};

export default CodRemittanceStatusBadge;