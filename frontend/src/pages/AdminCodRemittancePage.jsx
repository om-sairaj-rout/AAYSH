import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Download, Upload, Wallet, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "../utils/toast";
import { canAccess, hasGlobalDataAccess } from "../utils/permissions";
import { getCompanySelector } from "../api/companyAPI";
import OrderDateRangePicker from "../components/OrderDateRangePicker";
import { formatDisplayDate } from "../utils/dateTime";
import {
  getAdminCodSummary,
  getAdminCodSettlements,
  downloadAdminCodExport,
  previewCourierSettlement,
  confirmCourierSettlement,
  verifyCourierSettlementBank,
  downloadCourierSettlementTemplate,
  downloadCourierSettlementErrorReport,
  previewRazorpayxPayout,
  initiateRazorpayxPayout,
  bulkUpdateCodSettlementStatus,
  markManualClientRemittance,
  listAdminBankAccounts,
  verifyAdminBankAccount,
  initiateAdminRazorpayXBankValidation,
  refreshAdminRazorpayXBankValidation,
} from "../api/codRemittanceAPI";
import CodRemittanceStatusEditor from "../components/codRemittance/CodRemittanceStatusEditor";
import ConfirmCodPayoutModal from "../components/codRemittance/ConfirmCodPayoutModal";
import RazorpayXBalanceCard from "../components/codRemittance/RazorpayXBalanceCard";
import ShippingStatusBadge from "../components/ShippingStatusBadge";

const formatMoney = (v) =>
  `₹${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TABS = [
  { id: "all", label: "All COD Orders" },
  { id: "courier_pending", label: "Courier Pending" },
  { id: "ready_for_payout", label: "Ready for Payout" },
  { id: "processing", label: "Processing" },
  { id: "remitted", label: "Remitted" },
  { id: "failed_disputed", label: "Failed / Disputed" },
];

const RAZORPAY_LOCKED = new Set(["processing", "remitted", "failed", "reversed"]);

const canSelectOrder = (row) => !RAZORPAY_LOCKED.has(row.codRemittanceStatus);

const payButtonTitle = (row, canPayWrite) => {
  if (!canPayWrite) return "Insufficient permissions.";
  if (!row.payEligible) return row.payIneligibleReason || "Not eligible for payout";
  return "Initiate RazorpayX payout";
};

const defaultRange = () => {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 90);
  const f = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { from: f(start), to: f(end) };
};

const AdminCodRemittancePage = () => {
  const { user } = useSelector((state) => state.auth);
  const globalScope = hasGlobalDataAccess(user);
  const canPayWrite = canAccess(user, "codRemittanceAdmin", "write");
  const [openStatusDropdownId, setOpenStatusDropdownId] = useState(null);
  const [razorpayXReady, setRazorpayXReady] = useState(false);

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState(defaultRange);
  const [companyId, setCompanyId] = useState("ALL");
  const [companies, setCompanies] = useState([]);
  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [courierBatch, setCourierBatch] = useState(null);
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [bankVerifyOpen, setBankVerifyOpen] = useState(false);
  const [bankRemarks, setBankRemarks] = useState("");
  const [payPreview, setPayPreview] = useState(null);
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);
  const [bankActionRemarks, setBankActionRemarks] = useState("");
  const [bankActionTarget, setBankActionTarget] = useState(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    payoutMode: "IMPS",
    remarks: "",
  });
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [courierConfirmOpen, setCourierConfirmOpen] = useState(false);
  const [courierConfirmIds, setCourierConfirmIds] = useState([]);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [manualRemitTarget, setManualRemitTarget] = useState(null);
  const [manualRemitSubmitting, setManualRemitSubmitting] = useState(false);
  const [manualRemitForm, setManualRemitForm] = useState({
    paymentDate: "",
    paymentMode: "bank_transfer",
    utrNumber: "",
    remarks: "",
    confirmCourierPaymentReceived: false,
    confirmClientPaymentCompletedManually: false,
  });
  const [razorpayxConfigured, setRazorpayxConfigured] = useState(false);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [viewMode, setViewMode] = useState("orders");

  const queryParams = useMemo(
    () => ({
      page: pagination.page,
      per_page: 20,
      tab,
      search,
      fromDate: dateRange.from,
      toDate: dateRange.to,
      companyId: globalScope ? companyId : undefined,
    }),
    [tab, search, dateRange, pagination.page, companyId, globalScope]
  );

  const loadSummary = async () => {
    const res = await getAdminCodSummary(
      globalScope && companyId !== "ALL" ? { companyId } : {}
    );
    setSummary(res.summary);
  };

  const loadRows = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getAdminCodSettlements(queryParams);
      const freshRows = res.data || [];
      setRows(freshRows);
      setRazorpayXReady(Boolean(res.razorpayXEnabled));
      setPagination((p) => ({ ...p, ...res.pagination }));
      setSelectedMap((prev) => {
        if (!prev.size) return prev;
        const rowById = new Map(freshRows.map((r) => [r._id, r]));
        const next = new Map();
        for (const [id, snapshot] of prev) {
          const fresh = rowById.get(id) || snapshot;
          next.set(id, {
            _id: fresh._id,
            companyID: fresh.companyID,
            companyName: fresh.companyName,
            codAmount: fresh.codAmount,
            payEligible: fresh.payEligible,
            payIneligibleReason: fresh.payIneligibleReason,
            codRemittanceStatus: fresh.codRemittanceStatus,
            externalOrderId: fresh.externalOrderId,
            awbNumber: fresh.awbNumber,
          });
        }
        return next;
      });
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [queryParams]);

  const loadBanks = async () => {
    const res = await listAdminBankAccounts();
    setBankAccounts(res.data || []);
  };

  useEffect(() => {
    if (globalScope) {
      getCompanySelector()
        .then((res) => setCompanies(res.companies || res.data || res.payload || []))
        .catch(() => {});
    }
    loadBanks();
  }, [globalScope]);

  useEffect(() => {
    loadSummary();
    loadRows();
  }, [loadRows]);

  useEffect(() => {
    setPagination((p) => ({ ...p, page: 1 }));
  }, [search, dateRange, companyId, tab]);

  const eligibleSelectedEntries = useMemo(() => {
    const rowById = new Map(rows.map((r) => [r._id, r]));
    return [...selectedMap.keys()]
      .map((id) => rowById.get(id) || selectedMap.get(id))
      .filter(Boolean)
      .filter((r) => r.payEligible);
  }, [selectedMap, rows]);

  const bulkPayStats = useMemo(() => {
    const companies = new Set(eligibleSelectedEntries.map((e) => e.companyID));
    const total = eligibleSelectedEntries.reduce(
      (sum, e) => sum + Number(e.codAmount || 0),
      0
    );
    return {
      orders: eligibleSelectedEntries.length,
      companies: companies.size,
      total,
    };
  }, [eligibleSelectedEntries]);

  const bulkPayDisabledReason = useMemo(() => {
    if (!canPayWrite) return "Insufficient permissions.";
    if (!selectedMap.size) return "No eligible orders selected.";
    if (!bulkPayStats.orders) {
      if (!razorpayXReady) return "RazorpayX is not configured.";
      return "No eligible orders selected.";
    }
    return "";
  }, [bulkPayStats.orders, selectedMap.size, razorpayXReady, canPayWrite]);

  const toggleSelectRow = (row) => {
    if (!canSelectOrder(row)) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(row._id)) next.delete(row._id);
      else {
        next.set(row._id, {
          _id: row._id,
          companyID: row.companyID,
          companyName: row.companyName,
          codAmount: row.codAmount,
          payEligible: row.payEligible,
          payIneligibleReason: row.payIneligibleReason,
          codRemittanceStatus: row.codRemittanceStatus,
          externalOrderId: row.externalOrderId,
          awbNumber: row.awbNumber,
        });
      }
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    const eligibleOnPage = rows.filter((r) => canSelectOrder(r));
    const allSelected = eligibleOnPage.every((r) => selectedMap.has(r._id));
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        eligibleOnPage.forEach((r) => next.delete(r._id));
      } else {
        eligibleOnPage.forEach((r) =>
          next.set(r._id, {
            _id: r._id,
            companyID: r.companyID,
            companyName: r.companyName,
            codAmount: r.codAmount,
            payEligible: r.payEligible,
            payIneligibleReason: r.payIneligibleReason,
            codRemittanceStatus: r.codRemittanceStatus,
            externalOrderId: r.externalOrderId,
            awbNumber: r.awbNumber,
          })
        );
      }
      return next;
    });
  };

  const clearSelection = () => setSelectedMap(new Map());

  const pageEligible = rows.filter((r) => canSelectOrder(r));
  const pageAllEligibleSelected =
    pageEligible.length > 0 && pageEligible.every((r) => selectedMap.has(r._id));

  const handleCourierUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await previewCourierSettlement(file);
      setCourierBatch(res.batch);
      setCourierModalOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
    e.target.value = "";
  };

  const confirmCourier = async () => {
    try {
      await confirmCourierSettlement(courierBatch._id);
      toast.success("Courier settlement confirmed");
      setBankVerifyOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const verifyCourierBank = async () => {
    try {
      await verifyCourierSettlementBank(courierBatch._id, {
        bankReceiptVerified: true,
        bankReceiptRemarks: bankRemarks,
      });
      toast.success("Courier bank receipt verified — orders ready for payout");
      setCourierModalOpen(false);
      setBankVerifyOpen(false);
      setCourierBatch(null);
      loadSummary();
      loadRows();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openPayModalForIds = async (ids) => {
    if (!ids.length) {
      toast.error("Select eligible orders to pay");
      return;
    }
    try {
      const res = await previewRazorpayxPayout(ids);
      setRazorpayxConfigured(Boolean(res.razorpayXConfigured));
      setPayPreview(res);
      setPayForm((f) => ({ ...f, payoutMode: res.supportedModes?.[0] || "IMPS" }));
      setPayModalOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openBulkPayModal = () =>
    openPayModalForIds(eligibleSelectedEntries.map((e) => e._id));

  const openSinglePayModal = (row) => {
    if (!row.payEligible) return;
    openPayModalForIds([row._id]);
  };

  const submitPayment = async () => {
    if (!payPreview?.companyGroups?.every((g) => g.allEligible)) {
      toast.error("One or more selected orders are not eligible for payout");
      return;
    }
    const ids = payPreview.companyGroups.flatMap((g) =>
      g.orders.filter((o) => o.eligible).map((o) => o._id)
    );
    try {
      setPaySubmitting(true);
      const payoutBankSeals = {};
      for (const g of payPreview.companyGroups || []) {
        if (g.payoutBankSeal) payoutBankSeals[g.companyID] = g.payoutBankSeal;
      }
      const res = await initiateRazorpayxPayout({
        settlementIds: ids,
        payoutMode: payForm.payoutMode,
        remarks: payForm.remarks,
        payoutBankSeals,
      });
      const ok = res.results?.length || 0;
      const fail = res.errors?.length || 0;
      if (ok) toast.success(`Payout initiated for ${ok} company group(s)`);
      if (fail) toast.error(`${fail} company group(s) could not be paid`);
      setPayModalOpen(false);
      setPayPreview(null);
      setBalanceRefreshKey((k) => k + 1);
      clearSelection();
      loadSummary();
      loadRows();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPaySubmitting(false);
    }
  };

  const applyStatusTransition = async (settlementIds, action) => {
    if (!settlementIds.length) return;
    try {
      setStatusUpdating(true);
      const res = await bulkUpdateCodSettlementStatus({ settlementIds, action });
      toast.success(
        res.updated != null
          ? `Updated ${res.updated} order(s)`
          : "Status updated"
      );
      loadSummary();
      loadRows();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setStatusUpdating(false);
    }
  };

  const requestCourierPaymentConfirm = (ids) => {
    if (!ids.length) return;
    setCourierConfirmIds(ids);
    setCourierConfirmOpen(true);
  };

  const handleStatusTransition = (row, action) => {
    if (action === "confirm_courier_payment") {
      requestCourierPaymentConfirm([row._id]);
      return;
    }
    if (action === "mark_manual_remitted") {
      setManualRemitTarget(row);
      setManualRemitForm({
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMode: "bank_transfer",
        utrNumber: "",
        remarks: "",
        confirmCourierPaymentReceived: false,
        confirmClientPaymentCompletedManually: false,
      });
      return;
    }
    applyStatusTransition([row._id], action);
  };

  const submitManualRemittance = async () => {
    if (!manualRemitTarget) return;
    if (!manualRemitForm.utrNumber.trim()) {
      toast.error("Payment reference / UTR is required");
      return;
    }
    const fromCourierPending = manualRemitTarget.codRemittanceStatus === "courier_pending";
    if (
      fromCourierPending &&
      (!manualRemitForm.confirmCourierPaymentReceived ||
        !manualRemitForm.confirmClientPaymentCompletedManually)
    ) {
      toast.error("Confirm courier receipt and manual client payment before continuing");
      return;
    }
    try {
      setManualRemitSubmitting(true);
      await markManualClientRemittance({
        settlementId: manualRemitTarget._id,
        utrNumber: manualRemitForm.utrNumber.trim(),
        paymentDate: manualRemitForm.paymentDate || undefined,
        paymentMode: manualRemitForm.paymentMode,
        remarks: manualRemitForm.remarks,
        ...(fromCourierPending
          ? {
              confirmCourierPaymentReceived: true,
              confirmClientPaymentCompletedManually: true,
            }
          : {}),
      });
      toast.success("Marked as manually remitted");
      setManualRemitTarget(null);
      loadSummary();
      loadRows();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setManualRemitSubmitting(false);
    }
  };

  const confirmCourierPayment = async () => {
    await applyStatusTransition(courierConfirmIds, "confirm_courier_payment");
    setCourierConfirmOpen(false);
    setCourierConfirmIds([]);
  };

  const bulkConfirmCourierFromSelection = () => {
    const ids = [...selectedMap.values()]
      .filter((r) => r.codRemittanceStatus === "courier_pending")
      .map((r) => r._id);
    if (!ids.length) {
      toast.error("Select courier-pending orders to confirm payment");
      return;
    }
    requestCourierPaymentConfirm(ids);
  };

  const cards = [
    { label: "Total COD Collected", value: summary?.totalCodCollected },
    { label: "Pending from Courier", value: summary?.pendingFromCourier },
    { label: "Pending Client Payout", value: summary?.pendingClientPayout },
    { label: "Total Remitted", value: summary?.totalRemitted },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#1B2B4B]">COD Remittance</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setViewMode("orders")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold ${viewMode === "orders" ? "bg-[#1B2B4B] text-white" : "bg-slate-100"}`}
          >
            Orders
          </button>
          <button
            type="button"
            onClick={() => setViewMode("banks")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold ${viewMode === "banks" ? "bg-[#1B2B4B] text-white" : "bg-slate-100"}`}
          >
            Bank verification
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {cards.map((c) => (
          <div
            key={c.label}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
              {c.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-[#1B2B4B]">
              {formatMoney(c.value)}
            </p>
          </div>
        ))}
      </div>

      {canAccess(user, "codRemittanceAdmin", "read") && (
        <RazorpayXBalanceCard compact key={balanceRefreshKey} autoLoad />
      )}

      {viewMode === "banks" ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 text-left">Company</th>
                <th className="p-3 text-left">Account</th>
                <th className="p-3 text-left">IFSC</th>
                <th className="p-3 text-left">Active</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Action</th>
              </tr>
            </thead>
            <tbody>
              {bankAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">
                    No bank submissions yet.
                  </td>
                </tr>
              ) : (
                bankAccounts.map((b) => (
                  <tr key={b._id} className="border-t border-slate-100">
                    <td className="p-3">
                      <span className="font-semibold text-[#1B2B4B]">{b.companyID}</span>
                    </td>
                    <td className="p-3">
                      {b.accountHolderName}
                      <br />
                      <span className="text-slate-500">{b.accountNumberMasked}</span>
                    </td>
                    <td className="p-3">{b.ifscCode}</td>
                    <td className="p-3">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          b.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {b.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="p-3">
                      <p className="font-medium">{b.verificationDisplayLabel || b.verificationStatus}</p>
                      {b.razorpayXRegisteredName ? (
                        <p className="text-xs text-slate-500 mt-1">
                          Bank name: {b.razorpayXRegisteredName}
                        </p>
                      ) : null}
                      {b.razorpayXValidationFailureReason ? (
                        <p className="text-xs text-rose-600 mt-1">{b.razorpayXValidationFailureReason}</p>
                      ) : null}
                    </td>
                    <td className="p-3">
                      {canPayWrite && (
                        <div className="flex flex-col gap-1 items-start">
                          {b.verificationDisplayStatus === "verification_in_progress" && (
                            <button
                              type="button"
                              className="text-xs font-bold text-[#1B2B4B]"
                              onClick={async () => {
                                try {
                                  await refreshAdminRazorpayXBankValidation(b._id);
                                  toast.success("Validation status refreshed");
                                  loadBanks();
                                } catch (err) {
                                  toast.error(err.message);
                                }
                              }}
                            >
                              Refresh status
                            </button>
                          )}
                          {["not_verified", "validation_failed", "reverification_required", "rejected"].includes(
                            b.verificationDisplayStatus
                          ) && (
                            <button
                              type="button"
                              className="text-xs font-bold text-indigo-700"
                              onClick={async () => {
                                const retry = b.verificationDisplayStatus === "validation_failed";
                                const testSim = b.testBankSimulationEnabled && !b.razorpayXLiveMode;
                                const msg = retry
                                  ? `Retry RazorpayX validation for ${b.accountHolderName} (${b.companyID})? Charges may apply.`
                                  : testSim
                                    ? `Run TEST-ONLY simulated verification for ${b.accountHolderName} (${b.companyID})? Not bank-certified; admin approval still required.`
                                    : `Verify ${b.accountHolderName} (${b.companyID}) via RazorpayX? This may initiate a small validation transfer (charges/fees may apply).`;
                                if (!window.confirm(msg)) return;
                                try {
                                  if (retry) {
                                    await refreshAdminRazorpayXBankValidation(b._id, { retry: true });
                                  } else {
                                    await initiateAdminRazorpayXBankValidation(b._id, {
                                      acknowledgeTestSimulation: testSim,
                                    });
                                  }
                                  toast.success("Bank validation started");
                                  loadBanks();
                                } catch (err) {
                                  toast.error(err.message);
                                }
                              }}
                            >
                              {b.verificationDisplayStatus === "validation_failed"
                                ? "Retry validation"
                                : b.testBankSimulationEnabled && !b.razorpayXLiveMode
                                  ? "Simulate test verification"
                                  : "Verify bank account"}
                            </button>
                          )}
                          {["bank_validated_pending_approval", "name_mismatch"].includes(
                            b.verificationDisplayStatus
                          ) && (
                            <button
                              type="button"
                              className="text-xs font-bold text-emerald-700"
                              onClick={() => {
                                setBankActionTarget({ bankAccountId: b._id, action: "approve" });
                                setBankActionRemarks("");
                              }}
                            >
                              Approve beneficiary
                            </button>
                          )}
                          {b.verificationDisplayStatus !== "rejected" && (
                            <button
                              type="button"
                              className="text-xs font-bold text-red-600"
                              onClick={() => {
                                setBankActionTarget({ bankAccountId: b._id, action: "reject" });
                                setBankActionRemarks("");
                              }}
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                  tab === t.id ? "bg-[#1B2B4B] text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col xl:flex-row gap-3 xl:items-end">
            <input
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm flex-1"
              placeholder="Search AWB or Order ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {globalScope && (
              <select
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
              >
                <option value="ALL">All companies</option>
                {companies.map((c) => (
                  <option key={c.companyID} value={c.companyID}>
                    {c.companyName || c.companyID}
                  </option>
                ))}
              </select>
            )}
            <OrderDateRangePicker value={dateRange} onChange={setDateRange} />
            <button
              type="button"
              onClick={() => downloadCourierSettlementTemplate()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold bg-white hover:bg-slate-50"
            >
              <Download size={16} />
              Download Excel Template
            </button>
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold cursor-pointer bg-white hover:bg-slate-50">
              <Upload size={16} />
              Courier Excel Upload
              <input type="file" accept=".xlsx,.xls" className="hidden" onChange={handleCourierUpload} />
            </label>
            <button
              type="button"
              onClick={() => downloadAdminCodExport(queryParams)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold bg-white"
            >
              <Download size={16} />
              Export
            </button>
          </div>

          {selectedMap.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <span className="font-semibold text-[#1B2B4B]">
                {bulkPayStats.orders} selected · {bulkPayStats.companies} companies ·{" "}
                {formatMoney(bulkPayStats.total)}
              </span>
              <span className="inline-flex" title={bulkPayDisabledReason || undefined}>
                <button
                  type="button"
                  onClick={openBulkPayModal}
                  disabled={!canPayWrite || !bulkPayStats.orders || paySubmitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1B2B4B] text-white px-4 py-2 text-xs font-bold disabled:opacity-40 pointer-events-auto"
                >
                  <Wallet size={14} />
                  Bulk Pay
                </button>
              </span>
              <button
                type="button"
                onClick={bulkConfirmCourierFromSelection}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold"
              >
                Confirm courier payment
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="text-xs font-bold text-slate-500 underline"
              >
                Clear selection
              </button>
            </div>
          )}

          <div className="responsive-table-wrap rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
                <tr>
                  <th className="p-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all eligible on page"
                      checked={pageAllEligibleSelected}
                      disabled={!pageEligible.length}
                      onChange={toggleSelectAllOnPage}
                    />
                  </th>
                  <th className="p-3">Order ID</th>
                  <th className="p-3">AWB</th>
                  <th className="p-3">Company</th>
                  <th className="p-3">Courier</th>
                  <th className="p-3">COD</th>
                  <th className="p-3">Shipment status</th>
                  <th className="p-3">Delivered</th>
                  <th className="p-3">COD remittance</th>
                  <th className="p-3">Pay</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      Loading…
                    </td>
                  </tr>
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      No records.
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r._id} className="border-t border-slate-100">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          disabled={!canSelectOrder(r)}
                          checked={selectedMap.has(r._id)}
                          onChange={() => toggleSelectRow(r)}
                        />
                      </td>
                      <td className="p-3 font-medium">{r.externalOrderId}</td>
                      <td className="p-3">{r.awbNumber}</td>
                      <td className="p-3">{r.companyName || r.companyID}</td>
                      <td className="p-3">{r.courierName || "—"}</td>
                      <td className="p-3">{formatMoney(r.codAmount)}</td>
                      <td className="p-3">
                        <ShippingStatusBadge status={r.shippingStatus} />
                      </td>
                      <td className="p-3">{formatDisplayDate(r.deliveredAt)}</td>
                      <td className="p-3">
                        <CodRemittanceStatusEditor
                          dropdownId={r._id}
                          openDropdownId={openStatusDropdownId}
                          setOpenDropdownId={setOpenStatusDropdownId}
                          status={r.codRemittanceStatus}
                          options={r.manualStatusOptions || []}
                          disabled={statusUpdating}
                          onTransition={(action) => handleStatusTransition(r, action)}
                        />
                        {r.utrNumber ? (
                          <p className="mt-1 text-[10px] text-slate-400">UTR {r.utrNumber}</p>
                        ) : null}
                      </td>
                      <td className="p-3">
                        <span className="inline-flex" title={payButtonTitle(r, canPayWrite)}>
                          <button
                            type="button"
                            disabled={!canPayWrite || !r.payEligible || paySubmitting}
                            onClick={() => openSinglePayModal(r)}
                            className="rounded-lg bg-[#1B2B4B] px-3 py-1 text-[11px] font-bold text-white disabled:opacity-35"
                          >
                            Pay
                          </button>
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <p>
              Page {pagination.page} of {pagination.totalPages || 1}
              {pagination.total != null ? ` · ${pagination.total} records` : ""}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPagination((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= (pagination.totalPages || 1) || loading}
                onClick={() =>
                  setPagination((p) => ({
                    ...p,
                    page: Math.min(p.totalPages || 1, p.page + 1),
                  }))
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </>
      )}

      {courierModalOpen && courierBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-auto p-5">
            <h3 className="font-bold text-[#1B2B4B] mb-2">Courier settlement preview</h3>
            <p className="text-sm text-slate-500 mb-3">Batch {courierBatch.batchRef}</p>
            <p className="text-sm font-semibold text-[#1B2B4B] mb-2">
              Eligible matched amount: {formatMoney(courierBatch.totalMatchedAmount)}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mb-4">
              {Object.entries(courierBatch.stats || {}).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-2">
                  <p className="uppercase text-slate-400">{k.replace(/_/g, " ")}</p>
                  <p className="font-bold">{v}</p>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="mb-3 text-xs font-bold text-[#1B2B4B] underline"
              onClick={() => downloadCourierSettlementErrorReport(courierBatch._id)}
            >
              Download error report (Excel)
            </button>
            <div className="max-h-64 overflow-auto border rounded-xl mb-4">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="p-2 text-left">AWB</th>
                    <th className="p-2 text-left">Amount</th>
                    <th className="p-2 text-left">Match</th>
                  </tr>
                </thead>
                <tbody>
                  {courierBatch.items?.map((item, idx) => (
                    <tr key={idx} className="border-t">
                      <td className="p-2">{item.awbNumber}</td>
                      <td className="p-2">{item.codAmount}</td>
                      <td className="p-2">{item.matchType}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!bankVerifyOpen ? (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl border text-sm"
                  onClick={() => setCourierModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold"
                  onClick={confirmCourier}
                >
                  Confirm matches
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm font-semibold">Verify actual bank receipt from courier</p>
                <textarea
                  className="w-full rounded-xl border border-slate-200 p-2 text-sm"
                  placeholder="Receipt remarks"
                  value={bankRemarks}
                  onChange={(e) => setBankRemarks(e.target.value)}
                />
                <button
                  type="button"
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-sm font-bold"
                  onClick={verifyCourierBank}
                >
                  Verify bank receipt
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {courierConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4">
            <h3 className="font-bold text-[#1B2B4B]">Confirm courier payment</h3>
            <p className="text-sm text-slate-600">
              Have you received the COD payment for{" "}
              {courierConfirmIds.length === 1
                ? "this order"
                : `these ${courierConfirmIds.length} orders`}{" "}
              from the courier?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => {
                  setCourierConfirmOpen(false);
                  setCourierConfirmIds([]);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusUpdating}
                className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold disabled:opacity-50"
                onClick={confirmCourierPayment}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {bankActionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
            <h3 className="text-lg font-bold text-[#1B2B4B]">
              {bankActionTarget.action === "approve" ? "Approve beneficiary" : "Reject bank account"}
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              {bankActionTarget.action === "approve"
                ? "Confirm this account belongs to an authorized beneficiary of the client company."
                : "Provide a reason for rejection."}
            </p>
            <textarea
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm min-h-[80px]"
              placeholder={
                bankActionTarget.action === "approve"
                  ? "Optional notes (required if name mismatch)"
                  : "Rejection reason (required)"
              }
              value={bankActionRemarks}
              onChange={(e) => setBankActionRemarks(e.target.value)}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => setBankActionTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold"
                onClick={async () => {
                  try {
                    await verifyAdminBankAccount(bankActionTarget.bankAccountId, {
                      verificationStatus:
                        bankActionTarget.action === "approve" ? "verified" : "rejected",
                      verificationRemarks: bankActionRemarks,
                    });
                    toast.success(
                      bankActionTarget.action === "approve" ? "Bank approved" : "Bank rejected"
                    );
                    setBankActionTarget(null);
                    loadBanks();
                  } catch (err) {
                    toast.error(err.message);
                  }
                }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {manualRemitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 border border-slate-200 shadow-xl">
            <h3 className="text-lg font-bold text-[#1B2B4B]">Confirm manual remittance</h3>
            <p className="text-sm text-slate-600 mt-2">
              {manualRemitTarget.codRemittanceStatus === "courier_pending"
                ? "Confirm courier COD receipt and that the client was paid manually outside RazorpayX. No RazorpayX payout or balance deduction will occur."
                : "Record COD already paid to the client outside RazorpayX. No RazorpayX payout will be initiated."}
            </p>
            <dl className="mt-3 text-sm space-y-1 text-slate-700">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Company</dt>
                <dd>{manualRemitTarget.companyName || manualRemitTarget.companyID}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">Order</dt>
                <dd>{manualRemitTarget.externalOrderId}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-400">AWB</dt>
                <dd>{manualRemitTarget.awbNumber}</dd>
              </div>
              <div className="flex justify-between gap-2 font-semibold">
                <dt className="text-slate-400">COD amount</dt>
                <dd>{formatMoney(manualRemitTarget.codAmount)}</dd>
              </div>
            </dl>
            <div className="mt-4 grid gap-3">
              <label className="text-xs font-semibold text-slate-500">
                Payment date
                <input
                  type="date"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  value={manualRemitForm.paymentDate}
                  onChange={(e) =>
                    setManualRemitForm((f) => ({ ...f, paymentDate: e.target.value }))
                  }
                />
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Payment mode
                <select
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  value={manualRemitForm.paymentMode}
                  onChange={(e) =>
                    setManualRemitForm((f) => ({ ...f, paymentMode: e.target.value }))
                  }
                >
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="neft">NEFT</option>
                  <option value="imps">IMPS</option>
                  <option value="rtgs">RTGS</option>
                  <option value="upi">UPI</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Transaction reference / UTR *
                <input
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  value={manualRemitForm.utrNumber}
                  onChange={(e) =>
                    setManualRemitForm((f) => ({ ...f, utrNumber: e.target.value }))
                  }
                  required
                />
              </label>
              <label className="text-xs font-semibold text-slate-500">
                Remarks (optional)
                <textarea
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  rows={2}
                  value={manualRemitForm.remarks}
                  onChange={(e) =>
                    setManualRemitForm((f) => ({ ...f, remarks: e.target.value }))
                  }
                />
              </label>
              {manualRemitTarget.codRemittanceStatus === "courier_pending" ? (
                <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-sm text-slate-700">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 rounded border-slate-300"
                      checked={manualRemitForm.confirmCourierPaymentReceived}
                      onChange={(e) =>
                        setManualRemitForm((f) => ({
                          ...f,
                          confirmCourierPaymentReceived: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      I confirm the courier has remitted this COD amount to us and payment has been
                      received.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 rounded border-slate-300"
                      checked={manualRemitForm.confirmClientPaymentCompletedManually}
                      onChange={(e) =>
                        setManualRemitForm((f) => ({
                          ...f,
                          confirmClientPaymentCompletedManually: e.target.checked,
                        }))
                      }
                    />
                    <span>
                      I confirm the client has already been paid manually (outside RazorpayX) using
                      the reference above.
                    </span>
                  </label>
                </div>
              ) : null}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                disabled={manualRemitSubmitting}
                onClick={() => setManualRemitTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold disabled:opacity-50"
                disabled={
                  manualRemitSubmitting ||
                  (manualRemitTarget.codRemittanceStatus === "courier_pending" &&
                    (!manualRemitForm.confirmCourierPaymentReceived ||
                      !manualRemitForm.confirmClientPaymentCompletedManually ||
                      !manualRemitForm.utrNumber.trim()))
                }
                onClick={submitManualRemittance}
              >
                Confirm Remitted
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmCodPayoutModal
        open={payModalOpen && Boolean(payPreview)}
        onClose={() => {
          if (!paySubmitting) {
            setPayModalOpen(false);
            setPayPreview(null);
          }
        }}
        preview={payPreview}
        razorpayXConfigured={razorpayxConfigured}
        payoutMode={payForm.payoutMode}
        onPayoutModeChange={(mode) => setPayForm((f) => ({ ...f, payoutMode: mode }))}
        remarks={payForm.remarks}
        onRemarksChange={(remarks) => setPayForm((f) => ({ ...f, remarks }))}
        onConfirm={submitPayment}
        submitting={paySubmitting}
      />

    </div>
  );
};

export default AdminCodRemittancePage;