import { useCallback, useEffect, useState } from "react";
import { IndianRupee, Download } from "lucide-react";
import { toast } from "../utils/toast";
import { canAccess } from "../utils/permissions";
import { useSelector } from "react-redux";
import OrderDateRangePicker from "../components/OrderDateRangePicker";
import { formatDisplayDate } from "../utils/dateTime";
import {
  getUserCodSummary,
  getUserCodSettlements,
  downloadUserCodExport,
} from "../api/codRemittanceAPI";
import CompanyBankAccountsSection from "../components/codRemittance/CompanyBankAccountsSection";
import CodRemittanceStatusBadge from "../components/codRemittance/CodRemittanceStatusBadge";
import ShippingStatusBadge from "../components/ShippingStatusBadge";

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

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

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

      <CompanyBankAccountsSection canEdit={canEditBank} />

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
              <th className="p-3">Shipment Status</th>
              <th className="p-3">Delivery Date</th>
              <th className="p-3">COD Remittance Status</th>
              <th className="p-3">Remittance ID</th>
              <th className="p-3">Remittance Date</th>
              <th className="p-3">UTR</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-center text-slate-400">
                  No COD remittance records found.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="border-t border-slate-100">
                  <td className="p-3">{r.externalOrderId}</td>
                  <td className="p-3">{r.awbNumber}</td>
                  <td className="p-3">{formatMoney(r.codAmount)}</td>
                  <td className="p-3">
                    <ShippingStatusBadge status={r.shippingStatus} />
                  </td>
                  <td className="p-3">{formatDisplayDate(r.deliveredAt)}</td>
                  <td className="p-3">
                    <CodRemittanceStatusBadge status={r.codRemittanceStatus || r.clientRemittanceStatus} />
                  </td>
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
    </div>
  );
};

export default UserCodRemittancePage;