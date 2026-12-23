import { useCallback, useEffect, useState } from "react";
import { Landmark, RefreshCw } from "lucide-react";
import { getAdminRazorpayXBalance } from "../../api/codRemittanceAPI";

const formatMoney = (v) =>
  `₹${Number(v || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const RazorpayXBalanceCard = ({ compact = false, autoLoad = true, onBalanceChange }) => {
  const [state, setState] = useState({ loading: true, data: null, error: "" });

  const load = useCallback(
    async ({ refresh = false } = {}) => {
      try {
        setState((s) => ({ ...s, loading: true, error: "" }));
        const res = await getAdminRazorpayXBalance({ refresh });
        const balance = res.balance;
        setState({ loading: false, data: balance, error: "" });
        onBalanceChange?.(balance);
      } catch (error) {
        setState({ loading: false, data: null, error: error.message || "Unable to load balance" });
        onBalanceChange?.(null);
      }
    },
    [onBalanceChange]
  );

  useEffect(() => {
    if (autoLoad) load();
  }, [autoLoad, load]);

  const wrapperClass = compact
    ? "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
    : "bg-white rounded-[22px] shadow-[0_8px_30px_rgba(27,43,75,0.06)] border border-white overflow-hidden";

  return (
    <div className={wrapperClass}>
      <div
        className={`flex items-center justify-between ${
          compact ? "mb-2" : "px-5 py-3 bg-[#EEF2FF]"
        }`}
      >
        <p className={`font-bold text-[#1B2B4B] ${compact ? "text-xs uppercase tracking-wide" : "text-sm"}`}>
          <span className="inline-flex items-center gap-2">
            <Landmark size={compact ? 14 : 16} />
            RazorpayX Balance
          </span>
        </p>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B2B4B] hover:underline disabled:opacity-50"
          onClick={() => load({ refresh: true })}
          disabled={state.loading}
        >
          <RefreshCw size={12} className={state.loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>
      <div className={compact ? "" : "px-5 py-4"}>
        {state.loading && !state.data ? (
          <p className="text-sm text-slate-400">Loading balance…</p>
        ) : state.error ? (
          <p className="text-sm text-rose-600">{state.error}</p>
        ) : state.data ? (
          <>
            <p className={`text-slate-400 uppercase tracking-wide ${compact ? "text-[10px]" : "text-[11px] font-semibold"}`}>
              Available balance
            </p>
            <p className={`font-black text-[#1B2B4B] ${compact ? "text-xl mt-1" : "text-3xl mt-1"}`}>
              {formatMoney(state.data.availableAmountInr)}
            </p>
            <p className="text-xs text-slate-500 mt-2">
              {state.data.testMode ? "Test Mode" : "Live Mode"} ·{" "}
              {state.data.fetchedAt
                ? `Updated ${new Date(state.data.fetchedAt).toLocaleString("en-IN")}`
                : ""}
              {state.data.cached ? " (cached)" : ""}
            </p>
          </>
        ) : (
          <p className="text-sm text-slate-400">Balance unavailable</p>
        )}
      </div>
    </div>
  );
};

export default RazorpayXBalanceCard;