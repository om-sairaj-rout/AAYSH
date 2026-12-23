import { useEffect, useMemo, useState } from "react";
import { X, Landmark, Building2, Zap, ShieldCheck, AlertCircle, Banknote } from "lucide-react";

const formatMoney = (v) =>
  `₹${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const RTGS_MIN_AMOUNT = 200000;

const PAYOUT_MODE_OPTIONS = [
  {
    id: "IMPS",
    icon: Zap,
    title: "IMPS",
    description: "Usually instant bank transfer · 24×7 · Suitable for quick COD payouts",
  },
  {
    id: "NEFT",
    icon: Building2,
    title: "NEFT",
    description: "Regular bank transfer · 24×7 · Suitable for regular and bulk COD settlements",
  },
  {
    id: "RTGS",
    icon: Landmark,
    title: "RTGS",
    description: "Real-time high-value transfer · Minimum ₹2,00,000 per company payout",
  },
];

const ConfirmCodPayoutModal = ({
  open,
  onClose,
  preview,
  razorpayXConfigured,
  payoutMode,
  onPayoutModeChange,
  remarks,
  onRemarksChange,
  onConfirm,
  submitting,
}) => {
  const [reviewed, setReviewed] = useState(false);

  useEffect(() => {
    if (open) setReviewed(false);
  }, [open, preview]);

  const supportedModes = useMemo(
    () => new Set(preview?.supportedModes || ["IMPS", "NEFT", "RTGS"]),
    [preview]
  );

  const eligiblePayTotal = useMemo(() => {
    if (!preview?.companyGroups) return 0;
    return preview.companyGroups.reduce((sum, g) => {
      const groupTotal = (g.orders || [])
        .filter((o) => o.eligible)
        .reduce((s, o) => s + Number(o.codAmount || 0), 0);
      return sum + groupTotal;
    }, 0);
  }, [preview]);

  const eligibleOrderCount = useMemo(() => {
    if (!preview?.companyGroups) return 0;
    return preview.companyGroups.reduce(
      (n, g) => n + (g.orders || []).filter((o) => o.eligible).length,
      0
    );
  }, [preview]);

  const companyCount = preview?.companyGroups?.length || 0;

  const rtgsAllowedForAllCompanies = useMemo(() => {
    if (!preview?.companyGroups?.length) return false;
    return preview.companyGroups.every((g) => {
      const pay = (g.orders || [])
        .filter((o) => o.eligible)
        .reduce((s, o) => s + Number(o.codAmount || 0), 0);
      return pay >= RTGS_MIN_AMOUNT;
    });
  }, [preview]);

  const isModeAvailable = (modeId) => {
    if (!supportedModes.has(modeId)) {
      return { ok: false, reason: "Not supported for your RazorpayX account" };
    }
    if (modeId === "RTGS" && !rtgsAllowedForAllCompanies) {
      return {
        ok: false,
        reason: "Each company payout must be at least ₹2,00,000 for RTGS",
      };
    }
    return { ok: true, reason: "" };
  };

  useEffect(() => {
    if (!open) return;
    const current = isModeAvailable(payoutMode);
    if (!current.ok) {
      const fallback = PAYOUT_MODE_OPTIONS.find((m) => isModeAvailable(m.id).ok)?.id || "IMPS";
      if (fallback !== payoutMode) onPayoutModeChange(fallback);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avoid loop on unstable onPayoutModeChange
  }, [open, preview, payoutMode, rtgsAllowedForAllCompanies, supportedModes]);

  if (!open || !preview) return null;

  const testMode = Boolean(preview.razorpayXTestMode);
  const razorpayXBalance = preview.razorpayXBalance;
  const balanceAvailable =
    razorpayXBalance && !razorpayXBalance.error && razorpayXBalance.availableAmountInr != null;
  const insufficientBalance = Boolean(
    preview.insufficientBalance ||
      (balanceAvailable && Number(razorpayXBalance.availableAmountInr) < eligiblePayTotal)
  );
  const canSubmit =
    razorpayXConfigured &&
    reviewed &&
    !submitting &&
    preview.companyGroups?.every((g) => g.allEligible) &&
    isModeAvailable(payoutMode).ok &&
    balanceAvailable &&
    !insufficientBalance;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
      <div
        className="flex flex-col w-full max-w-2xl max-h-[92vh] sm:max-h-[90vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-cod-payout-title"
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50/80">
          <div className="flex gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1B2B4B] text-white">
              <Banknote size={20} aria-hidden />
            </div>
            <div className="min-w-0">
              <h2 id="confirm-cod-payout-title" className="text-lg font-bold text-[#1B2B4B]">
                Confirm COD Payout
              </h2>
              <p className="text-sm text-slate-500">Review payment details before proceeding</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 disabled:opacity-50"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5 min-h-0">
          {!razorpayXConfigured && (
            <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              RazorpayX credentials are not configured on the server.
            </p>
          )}
          {testMode && razorpayXConfigured && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <strong>Test mode:</strong> This is a test payout. No real funds will be transferred.
            </p>
          )}

          <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-4 text-center">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total payout
            </p>
            <p className="mt-1 text-3xl font-bold text-[#1B2B4B]">{formatMoney(eligiblePayTotal)}</p>
            <p className="mt-2 text-sm text-slate-600">
              {eligibleOrderCount} order{eligibleOrderCount !== 1 ? "s" : ""} · {companyCount}{" "}
              compan{companyCount !== 1 ? "ies" : "y"}
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-[#1B2B4B]">RazorpayX balance</p>
              {testMode && (
                <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700">
                  Test Mode
                </span>
              )}
            </div>
            {razorpayXBalance?.error || razorpayXBalance?.message ? (
              <p className="text-rose-600 text-xs flex items-start gap-2">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                {razorpayXBalance.message || "Balance unavailable. Refresh preview or try again."}
              </p>
            ) : balanceAvailable ? (
              <>
                <p className="text-xs text-slate-500">Available for payouts</p>
                <p className="text-xl font-bold text-[#1B2B4B]">
                  {formatMoney(razorpayXBalance.availableAmountInr)}
                </p>
                <p className="text-xs text-slate-500">
                  Principal payout: {formatMoney(eligiblePayTotal)}
                </p>
                {insufficientBalance && (
                  <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-2 py-2 text-xs text-red-800">
                    <AlertCircle size={16} className="shrink-0" />
                    Insufficient RazorpayX balance for this payout principal. Recharge the RazorpayX
                    account or reduce the selection.
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">Balance not loaded.</p>
            )}
          </section>

          <section>
            <h3 className="text-sm font-bold text-[#1B2B4B] mb-2">Beneficiary details</h3>
            <div className="space-y-3 max-h-[min(40vh,280px)] overflow-y-auto pr-1">
              {preview.companyGroups?.map((g) => {
                const eligibleOrders = (g.orders || []).filter((o) => o.eligible);
                const groupPay = eligibleOrders.reduce(
                  (s, o) => s + Number(o.codAmount || 0),
                  0
                );
                const verified = g.bank?.verificationStatus === "verified";
                const activePayout = g.bank?.isActive !== false;
                return (
                  <div
                    key={g.companyID}
                    className="rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="font-bold text-[#1B2B4B]">{g.companyName || g.companyID}</p>
                      <p className="font-semibold text-[#1B2B4B]">{formatMoney(groupPay)}</p>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {eligibleOrders.length} selected order
                      {eligibleOrders.length !== 1 ? "s" : ""}
                    </p>
                    {g.bank ? (
                      <div className="mt-2 space-y-1 text-xs text-slate-600">
                        <p>
                          <span className="text-slate-400">Account holder:</span>{" "}
                          {g.bank.accountHolderName}
                        </p>
                        <p>
                          <span className="text-slate-400">Bank:</span> {g.bank.bankName}
                        </p>
                        <p>
                          <span className="text-slate-400">Account:</span>{" "}
                          {g.bank.accountNumberMasked}
                        </p>
                        <p>
                          <span className="text-slate-400">IFSC:</span> {g.bank.ifscCode}
                        </p>
                        <p className="text-xs text-slate-500">
                          Payout account:{" "}
                          <span className="font-semibold text-[#1B2B4B]">
                            {activePayout ? "Active company account" : "Not active"}
                          </span>
                        </p>
                        <p
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                            verified
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {verified ? (
                            <ShieldCheck size={14} aria-hidden />
                          ) : (
                            <AlertCircle size={14} aria-hidden />
                          )}
                          {verified ? "Verified bank account" : "Bank not verified"}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-red-600 font-medium">
                        Verified bank account missing
                      </p>
                    )}
                    <ul className="mt-2 max-h-20 overflow-y-auto text-xs text-slate-500 space-y-0.5 border-t border-slate-100 pt-2">
                      {g.orders?.map((o) => (
                        <li key={o._id}>
                          {o.externalOrderId} · AWB {o.awbNumber} — {formatMoney(o.codAmount)}
                          {!o.eligible ? (
                            <span className="text-red-600"> ({o.ineligibleReason})</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          <section>
            <h3 className="text-sm font-bold text-[#1B2B4B] mb-2">Payout mode</h3>
            <div className="grid gap-2 sm:grid-cols-1">
              {PAYOUT_MODE_OPTIONS.map((mode) => {
                const Icon = mode.icon;
                const { ok, reason } = isModeAvailable(mode.id);
                const selected = payoutMode === mode.id;
                return (
                  <label
                    key={mode.id}
                    className={`flex gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
                      !ok
                        ? "border-slate-100 bg-slate-50 opacity-70 cursor-not-allowed"
                        : selected
                          ? "border-[#1B2B4B] bg-[#1B2B4B]/5 ring-1 ring-[#1B2B4B]"
                          : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="payoutMode"
                      className="mt-1 shrink-0 accent-[#1B2B4B]"
                      value={mode.id}
                      checked={selected}
                      disabled={!ok}
                      onChange={() => ok && onPayoutModeChange(mode.id)}
                    />
                    <Icon size={20} className="shrink-0 text-[#1B2B4B] mt-0.5" aria-hidden />
                    <p>
                      <span className="text-sm font-bold text-[#1B2B4B]">{mode.title}</span>
                      <span className="block text-xs text-slate-500 mt-0.5">{mode.description}</span>
                      {!ok && reason ? (
                        <span className="block text-xs text-amber-700 mt-1">{reason}</span>
                      ) : null}
                    </p>
                  </label>
                );
              })}
            </div>
          </section>

          <section>
            <label htmlFor="cod-payout-remarks" className="block text-sm font-semibold text-[#1B2B4B]">
              Internal remarks <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="cod-payout-remarks"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm placeholder:text-slate-400 focus:border-[#1B2B4B] focus:outline-none focus:ring-1 focus:ring-[#1B2B4B]"
              rows={2}
              placeholder="Add internal notes for this payout (not sent to the beneficiary)"
              value={remarks}
              onChange={(e) => onRemarksChange(e.target.value)}
            />
          </section>

          <section className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-sm text-slate-600 space-y-3">
            <p>
              The payout will be transferred directly from your RazorpayX account to each
              company&apos;s verified beneficiary bank account. You cannot undo this action from
              the dashboard once initiated.
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 rounded border-slate-300 accent-[#1B2B4B]"
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
              />
              <span className="text-sm text-[#1B2B4B] font-medium">
                I have reviewed the payout amount and beneficiary details.
              </span>
            </label>
          </section>
        </div>

        <footer className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-t border-slate-200 bg-white">
          <p className="text-sm text-slate-600">
            Total: <span className="font-bold text-[#1B2B4B]">{formatMoney(eligiblePayTotal)}</span>
          </p>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="px-4 py-2.5 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold disabled:opacity-50 min-w-[8rem]"
              onClick={onConfirm}
              disabled={!canSubmit}
            >
              {submitting ? "Processing…" : `Pay ${formatMoney(eligiblePayTotal)}`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default ConfirmCodPayoutModal;