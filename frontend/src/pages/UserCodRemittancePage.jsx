import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Download, Building2 } from "lucide-react";
import { toast } from "../utils/toast";
import { canAccess } from "../utils/permissions";
import { useSelector } from "react-redux";
import OrderDateRangePicker from "../components/OrderDateRangePicker";
import { formatDisplayDate } from "../utils/dateTime";
import {
  getUserCodSummary,
  getUserCodSettlements,
  downloadUserCodExport,
  getUserBankAccount,
  submitUserBankAccount,
  getUserRemittanceHistory,
  downloadRemittanceStatement,
} from "../api/codRemittanceAPI";

const formatMoney = (v) =>
  `₹${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS_TABS = [
  { id: "all", label: "All" },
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

const UserCodRemittancePage = () => {
  const { user } = useSelector((state) => state.auth);
  const canEditBank = canAccess(user, "codRemittance", "write");

  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [dateRange, setDateRange] = useState(defaultRange);
  const [bank, setBank] = useState(null);
  const [bankForm, setBankForm] = useState({
    accountHolderName: "",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
    accountType: "current",
  });
  const [history, setHistory] = useState([]);

  const loadSummary = async () => {
    const res = await getUserCodSummary();
    setSummary(res.summary);
  };

  const loadRows = useCallback(async () => {
    try {
      setLoading(true);
      const res = await getUserCodSettlements({
        page: pagination.page,
        per_page: 20,
        tab,
        search,
        fromDate: dateRange.from,
        toDate: dateRange.to,
      });
      setRows(res.data || []);
      setPagination((p) => ({ ...p, ...res.pagination }));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [tab, search, dateRange, pagination.page]);

  const loadBank = async () => {
    const res = await getUserBankAccount();
    setBank(res.bank);
    if (res.bank) {
      setBankForm((f) => ({
        ...f,
        accountHolderName: res.bank.accountHolderName || "",
        bankName: res.bank.bankName || "",
        accountType: res.bank.accountType || "current",
        ifscCode: res.bank.ifscCode || "",
        accountNumber: "",
      }));
    }
  };

  const loadHistory = async () => {
    const res = await getUserRemittanceHistory({ per_page: 10 });
    setHistory(res.data || []);
  };

  useEffect(() => {
    loadSummary();
    loadBank();
    loadHistory();
  }, []);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const handleBankSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await submitUserBankAccount(bankForm);
      setBank(res.bank);
      toast.success("Bank details submitted for verification");
      setBankForm((f) => ({ ...f, accountNumber: "" }));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const cards = [
    { label: "Total COD Collected", value: summary?.totalCodCollected },
    { label: "Pending from Courier", value: summary?.pendingFromCourier },
    { label: "Pending Remittance", value: summary?.pendingRemittance },
    { label: "Total Remitted", value: summary?.totalRemitted },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-center gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-[#1B2B4B]">COD Remittance</h1>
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
            <p className="mt-2 text-2xl font-bold text-[#1B2B4B] flex items-center gap-1">
              <IndianRupee size={20} />
              {formatMoney(c.value).replace("₹", "")}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <Building2 size={18} className="text-[#1B2B4B]" />
          <h2 className="text-sm font-bold text-[#1B2B4B]">Company Bank Details</h2>
          {bank?.verificationStatus && (
            <span className="ml-auto text-xs font-bold uppercase px-2 py-1 rounded-full bg-slate-100 text-slate-600">
              {bank.verificationStatus}
            </span>
          )}
        </div>
        {bank && (
          <div className="mb-4 text-sm text-slate-600 grid sm:grid-cols-2 gap-2">
            <p>Account: {bank.accountHolderName}</p>
            <p>Bank: {bank.bankName}</p>
            <p>Account No: {bank.accountNumberMasked}</p>
            <p>IFSC: {bank.ifscCode}</p>
          </div>
        )}
        {canEditBank && (
          <form onSubmit={handleBankSubmit} className="grid sm:grid-cols-2 gap-3">
            <input
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              placeholder="Account holder name"
              value={bankForm.accountHolderName}
              onChange={(e) =>
                setBankForm({ ...bankForm, accountHolderName: e.target.value })
              }
              required
            />
            <input
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              placeholder="Bank name"
              value={bankForm.bankName}
              onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
              required
            />
            <input
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              placeholder="Account number"
              value={bankForm.accountNumber}
              onChange={(e) =>
                setBankForm({ ...bankForm, accountNumber: e.target.value })
              }
              required
            />
            <input
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
              placeholder="IFSC"
              value={bankForm.ifscCode}
              onChange={(e) =>
                setBankForm({ ...bankForm, ifscCode: e.target.value.toUpperCase() })
              }
              required
            />
            <select
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              value={bankForm.accountType}
              onChange={(e) =>
                setBankForm({ ...bankForm, accountType: e.target.value })
              }
            >
              <option value="current">Current</option>
              <option value="savings">Savings</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-[#1B2B4B] text-white text-sm font-bold py-2"
            >
              Save bank details
            </button>
          </form>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPagination((p) => ({ ...p, page: 1 }));
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-bold ${
              tab === t.id
                ? "bg-[#1B2B4B] text-white"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
        <input
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm flex-1"
          placeholder="Search AWB or Order ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <OrderDateRangePicker value={dateRange} onChange={setDateRange} />
        <button
          type="button"
          onClick={() =>
            downloadUserCodExport({
              tab,
              search,
              fromDate: dateRange.from,
              toDate: dateRange.to,
            })
          }
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-[#1B2B4B] bg-white hover:bg-slate-50"
        >
          <Download size={16} />
          Export Excel
        </button>
      </div>

      <div className="responsive-table-wrap rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Order ID</th>
              <th className="p-3">AWB</th>
              <th className="p-3">COD Amount</th>
              <th className="p-3">Delivery Date</th>
              <th className="p-3">Remittance Status</th>
              <th className="p-3">Remittance ID</th>
              <th className="p-3">Remittance Date</th>
              <th className="p-3">UTR</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-400">
                  No COD remittance records found.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="border-t border-slate-100">
                  <td className="p-3">{r.externalOrderId}</td>
                  <td className="p-3">{r.awbNumber}</td>
                  <td className="p-3">{formatMoney(r.codAmount)}</td>
                  <td className="p-3">{formatDisplayDate(r.deliveredAt)}</td>
                  <td className="p-3">{r.clientRemittanceStatus}</td>
                  <td className="p-3">{r.remittanceId || "—"}</td>
                  <td className="p-3">{formatDisplayDate(r.remittedAt)}</td>
                  <td className="p-3">{r.utrNumber || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => setPagination((p) => ({ ...p, page: p.page - 1 }))}
            className="px-3 py-1 rounded-lg border text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-500 py-1">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => setPagination((p) => ({ ...p, page: p.page + 1 }))}
            className="px-3 py-1 rounded-lg border text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-bold text-[#1B2B4B] mb-3">Remittance statements</h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400">No completed remittances yet.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {history.map((h) => (
              <li
                key={h._id}
                className="flex flex-wrap items-center gap-3 border-b border-slate-100 pb-2"
              >
                <span className="font-semibold text-[#1B2B4B]">{h.remittanceId}</span>
                <span>{formatMoney(h.totalPayableAmount)}</span>
                <span className="text-slate-500">{formatDisplayDate(h.completedAt)}</span>
                <button
                  type="button"
                  className="text-xs font-bold text-[#1B2B4B] underline"
                  onClick={() => downloadRemittanceStatement(h.remittanceId, "xlsx", false)}
                >
                  Excel
                </button>
                <button
                  type="button"
                  className="text-xs font-bold text-[#1B2B4B] underline"
                  onClick={() => downloadRemittanceStatement(h.remittanceId, "pdf", false)}
                >
                  PDF
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default UserCodRemittancePage;