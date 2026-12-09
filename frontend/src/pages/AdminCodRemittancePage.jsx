import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { IndianRupee, Download, Upload, Wallet } from "lucide-react";
import { toast } from "../utils/toast";
import { hasGlobalDataAccess } from "../utils/permissions";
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
  previewClientRemittance,
  recordClientRemittance,
  listAdminBankAccounts,
  verifyAdminBankAccount,
  getAdminRemittanceHistory,
  downloadRemittanceStatement,
} from "../api/codRemittanceAPI";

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

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState(defaultRange);
  const [companyId, setCompanyId] = useState("ALL");
  const [companies, setCompanies] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [courierBatch, setCourierBatch] = useState(null);
  const [courierModalOpen, setCourierModalOpen] = useState(false);
  const [bankVerifyOpen, setBankVerifyOpen] = useState(false);
  const [bankRemarks, setBankRemarks] = useState("");
  const [payPreview, setPayPreview] = useState(null);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState({
    utrNumber: "",
    paymentDate: "",
    remarks: "",
    paymentProof: null,
  });
  const [bankAccounts, setBankAccounts] = useState([]);
  const [viewMode, setViewMode] = useState("orders");
  const [remittanceHistory, setRemittanceHistory] = useState([]);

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
      setRows(res.data || []);
      setPagination((p) => ({ ...p, ...res.pagination }));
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
    getAdminRemittanceHistory({ per_page: 10 })
      .then((res) => setRemittanceHistory(res.data || []))
      .catch(() => {});
  }, [globalScope]);

  useEffect(() => {
    loadSummary();
    loadRows();
  }, [loadRows]);

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const eligibleSelected = rows.filter(
    (r) =>
      selected.has(r._id) &&
      r.clientRemittanceStatus === "ready_for_payout" &&
      !r.lockedForPayout
  );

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

  const openPayModal = async () => {
    const ids = eligibleSelected.map((r) => r._id);
    if (!ids.length) {
      toast.error("Select ready-for-payout orders from one company");
      return;
    }
    try {
      const res = await previewClientRemittance(ids);
      setPayPreview(res.preview);
      setPayModalOpen(true);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const submitPayment = async () => {
    try {
      const form = new FormData();
      form.append("settlementIds", JSON.stringify(payPreview.settlements.map((s) => s._id)));
      form.append("utrNumber", payForm.utrNumber);
      form.append("paymentDate", payForm.paymentDate || new Date().toISOString().slice(0, 10));
      form.append("remarks", payForm.remarks);
      form.append("paymentMethod", "manual_bank_transfer");
      if (payForm.paymentProof) form.append("paymentProof", payForm.paymentProof);
      await recordClientRemittance(form);
      toast.success("Client remittance recorded");
      setPayModalOpen(false);
      setPayPreview(null);
      setSelected(new Set());
      loadSummary();
      loadRows();
    } catch (err) {
      toast.error(err.message);
    }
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

      {viewMode === "banks" ? (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3 text-left">Company</th>
                <th className="p-3 text-left">Account</th>
                <th className="p-3 text-left">IFSC</th>
                <th className="p-3 text-left">Status</th>
                <th className="p-3 text-left">Action</th>
              </tr>
            </thead>
            <tbody>
              {bankAccounts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    No bank submissions yet.
                  </td>
                </tr>
              ) : (
                bankAccounts.map((b) => (
                  <tr key={b.companyID} className="border-t border-slate-100">
                    <td className="p-3">{b.companyID}</td>
                    <td className="p-3">
                      {b.accountHolderName}
                      <br />
                      <span className="text-slate-500">{b.accountNumber}</span>
                    </td>
                    <td className="p-3">{b.ifscCode}</td>
                    <td className="p-3">{b.verificationStatus}</td>
                    <td className="p-3">
                      {b.verificationStatus === "pending" && (
                        <p className="flex gap-2">
                          <button
                            type="button"
                            className="text-xs font-bold text-emerald-700"
                            onClick={async () => {
                              await verifyAdminBankAccount(b.companyID, {
                                verificationStatus: "verified",
                              });
                              toast.success("Bank verified");
                              loadBanks();
                            }}
                          >
                            Verify
                          </button>
                          <button
                            type="button"
                            className="text-xs font-bold text-red-600"
                            onClick={async () => {
                              await verifyAdminBankAccount(b.companyID, {
                                verificationStatus: "rejected",
                                verificationRemarks: "Rejected by admin",
                              });
                              toast.success("Bank rejected");
                              loadBanks();
                            }}
                          >
                            Reject
                          </button>
                        </p>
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
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold cursor-pointer bg-white hover:bg-slate-50">
              <Upload size={16} />
              Courier Excel
              <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleCourierUpload} />
            </label>
            <button
              type="button"
              onClick={() => downloadAdminCodExport(queryParams)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold bg-white"
            >
              <Download size={16} />
              Export
            </button>
            <button
              type="button"
              onClick={openPayModal}
              disabled={!eligibleSelected.length}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B2B4B] text-white px-4 py-2 text-sm font-bold disabled:opacity-40"
            >
              <Wallet size={16} />
              Pay Now ({eligibleSelected.length})
            </button>
          </div>

          <div className="responsive-table-wrap rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 text-left">
                <tr>
                  <th className="p-3 w-10" />
                  <th className="p-3">Order ID</th>
                  <th className="p-3">AWB</th>
                  <th className="p-3">Company</th>
                  <th className="p-3">Courier</th>
                  <th className="p-3">COD</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Delivered</th>
                  <th className="p-3">Courier settlement</th>
                  <th className="p-3">Client remittance</th>
                  <th className="p-3">Remittance date</th>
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
                        {r.clientRemittanceStatus === "ready_for_payout" && (
                          <input
                            type="checkbox"
                            checked={selected.has(r._id)}
                            onChange={() => toggleSelect(r._id)}
                          />
                        )}
                      </td>
                      <td className="p-3">{r.externalOrderId}</td>
                      <td className="p-3">{r.awbNumber}</td>
                      <td className="p-3">{r.companyName || r.companyID}</td>
                      <td className="p-3">{r.courierName || "—"}</td>
                      <td className="p-3">{formatMoney(r.codAmount)}</td>
                      <td className="p-3">{r.shippingStatus}</td>
                      <td className="p-3">{formatDisplayDate(r.deliveredAt)}</td>
                      <td className="p-3">{r.courierSettlementStatus}</td>
                      <td className="p-3">{r.clientRemittanceStatus}</td>
                      <td className="p-3">{formatDisplayDate(r.remittedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {courierModalOpen && courierBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] overflow-auto p-5">
            <h3 className="font-bold text-[#1B2B4B] mb-2">Courier settlement preview</h3>
            <p className="text-sm text-slate-500 mb-3">Batch {courierBatch.batchRef}</p>
            <div className="grid grid-cols-4 gap-2 text-xs mb-4">
              {Object.entries(courierBatch.stats || {}).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-2">
                  <p className="uppercase text-slate-400">{k}</p>
                  <p className="font-bold">{v}</p>
                </div>
              ))}
            </div>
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

      {viewMode === "orders" && remittanceHistory.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-bold text-[#1B2B4B] mb-2">Recent client remittances</h3>
          <ul className="text-sm space-y-1">
            {remittanceHistory.map((h) => (
              <li key={h._id} className="flex flex-wrap gap-3 items-center">
                <span className="font-semibold">{h.remittanceId}</span>
                <span>{h.companyName || h.companyID}</span>
                <span>{formatMoney(h.totalPayableAmount)}</span>
                <button
                  type="button"
                  className="text-xs underline font-bold text-[#1B2B4B]"
                  onClick={() => downloadRemittanceStatement(h.remittanceId, "xlsx", true)}
                >
                  Statement
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {payModalOpen && payPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3">
            <h3 className="font-bold text-[#1B2B4B]">Payment confirmation</h3>
            <p className="text-sm">
              <strong>{payPreview.companyName}</strong> ({payPreview.companyID})
            </p>
            <p className="text-sm text-slate-600">
              Beneficiary: {payPreview.bank?.accountHolderName} ·{" "}
              {payPreview.bank?.bankName} · {payPreview.bank?.accountNumberMasked} · IFSC{" "}
              {payPreview.bank?.ifscCode}
            </p>
            <p className="text-sm">
              {payPreview.shipmentCount} shipment(s) · Total{" "}
              <strong>{formatMoney(payPreview.totalPayableAmount)}</strong>
            </p>
            <input
              className="w-full rounded-xl border px-3 py-2 text-sm"
              placeholder="UTR number"
              value={payForm.utrNumber}
              onChange={(e) => setPayForm({ ...payForm, utrNumber: e.target.value })}
            />
            <input
              type="date"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              value={payForm.paymentDate}
              onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
            />
            <input
              type="file"
              className="w-full text-sm"
              onChange={(e) =>
                setPayForm({ ...payForm, paymentProof: e.target.files?.[0] || null })
              }
            />
            <textarea
              className="w-full rounded-xl border px-3 py-2 text-sm"
              placeholder="Remarks"
              value={payForm.remarks}
              onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
            />
            <p className="text-xs text-slate-400">
              RazorpayX payout API hooks reserved — manual transfer only for now.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="px-4 py-2 rounded-xl border text-sm"
                onClick={() => setPayModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-[#1B2B4B] text-white text-sm font-bold"
                onClick={submitPayment}
              >
                Confirm payment
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminCodRemittancePage;