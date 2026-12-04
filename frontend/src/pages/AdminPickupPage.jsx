import { useState, useEffect, useCallback, useRef } from 'react';
import { useSelector } from 'react-redux';
import { toast } from '../utils/toast';
import { canAccess } from '../utils/permissions';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
    getAdminPickupsAPI,
    completePickupAPI,
    failPickupAPI,
} from "../api/shipingAPI";
import { formatDisplayDate } from "../utils/dateTime";
import CompletePickupOrdersDialog from "../components/CompletePickupOrdersDialog";
import PickupScheduleOrdersDialog from "../components/PickupScheduleOrdersDialog";
import ReschedulePickupScheduleModal from "../components/ReschedulePickupScheduleModal";
import PickupBoxesCell from "../components/PickupBoxesCell";
import {
  cancelPickupScheduleAPI,
  reschedulePickupScheduleAPI,
} from "../api/pickupScheduleAPI";
import OrderDateRangePicker from "../components/OrderDateRangePicker";

/* ================= SINGLE FAIL PICKUP REASON MODAL ================= */
const FailPickupModal = ({ isOpen, onClose, pickup, onConfirmFail }) => {
  const [failureReason, setFailureReason] = useState('Premises Closed');
  const [customReason, setCustomReason] = useState('');

  if (!isOpen || !pickup) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const finalReason = failureReason === 'Other' ? customReason : failureReason;
    if (!finalReason) {
      toast.validation('Please specify a failure reason');
      return;
    }
    onConfirmFail(pickup._id, finalReason);
  };

  return (
    <div className="modal-overlay overflow-y-auto bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div>
            <h3 className="text-base font-bold text-slate-800">Mark Pickup as Failed</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Order #{pickup.externalOrderId || pickup.orderId} | AWB: <span className="font-mono text-indigo-600 font-bold">{pickup.awbNumber || 'N/A'}</span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
              Failure Reason <span className="text-rose-500">*</span>
            </label>
            <select
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
              className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all cursor-pointer"
            >
              <option value="Premises Closed">Premises Closed</option>
              <option value="Shipment Not Ready">Shipment Not Ready / Unpacked</option>
              <option value="Contact Person Unavailable">Contact Person / Seller Unavailable</option>
              <option value="Vehicle Issue / Courier Delay">Vehicle Issue / Courier Delay</option>
              <option value="Incorrect Address / Location">Incorrect Address / Location</option>
              <option value="Other">Other / Custom Reason</option>
            </select>
          </div>

          {failureReason === 'Other' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Custom Reason Details
              </label>
              <textarea
                rows={3}
                value={customReason}
                placeholder="Type specific failure reason..."
                onChange={(e) => setCustomReason(e.target.value)}
                className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all resize-none"
              />
            </div>
          )}

          {/* Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
            >
              Confirm Failure
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ================= BULK FAIL PICKUP REASON MODAL ================= */
const BulkFailPickupModal = ({ isOpen, onClose, selectedCount, onConfirmBulkFail }) => {
  const [failureReason, setFailureReason] = useState('Premises Closed');
  const [customReason, setCustomReason] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const finalReason = failureReason === 'Other' ? customReason : failureReason;
    if (!finalReason) {
      toast.validation('Please specify a failure reason');
      return;
    }
    onConfirmBulkFail(finalReason);
  };

  return (
    <div className="modal-overlay overflow-y-auto bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-100 w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
          <div>
            <h3 className="text-base font-bold text-slate-800">Bulk Mark Pickups as Failed</h3>
            <p className="text-xs text-rose-600 font-semibold mt-0.5">
              Applying failure status to {selectedCount} selected pickups
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
              Failure Reason for All Selected <span className="text-rose-500">*</span>
            </label>
            <select
              value={failureReason}
              onChange={(e) => setFailureReason(e.target.value)}
              className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all cursor-pointer"
            >
              <option value="Premises Closed">Premises Closed</option>
              <option value="Shipment Not Ready">Shipment Not Ready / Unpacked</option>
              <option value="Contact Person Unavailable">Contact Person / Seller Unavailable</option>
              <option value="Vehicle Issue / Courier Delay">Vehicle Issue / Courier Delay</option>
              <option value="Incorrect Address / Location">Incorrect Address / Location</option>
              <option value="Other">Other / Custom Reason</option>
            </select>
          </div>

          {failureReason === 'Other' && (
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase mb-1">
                Custom Reason Details
              </label>
              <textarea
                rows={3}
                value={customReason}
                placeholder="Type specific failure reason for bulk update..."
                onChange={(e) => setCustomReason(e.target.value)}
                className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 transition-all resize-none"
              />
            </div>
          )}

          {/* Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm"
            >
              Confirm Bulk Failure ({selectedCount})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ADMIN_TAB_TO_QUERY = {
  "Today's Pickups": "today",
  "Pending Pickups": "scheduled",
  "Future Pickups": "future",
  "Failed Pickups": "failed",
  "Completed Pickups": "completed",
  "All Pickups": "all",
};

const PICKUP_TAB_QUERY_KEYS = [
  "today",
  "scheduled",
  "future",
  "failed",
  "completed",
  "all",
];

const defaultTabPagination = () => ({
  page: 1,
  perPage: 20,
  total: 0,
  total_pages: 1,
});

const buildInitialTabPagination = () =>
  Object.fromEntries(
    PICKUP_TAB_QUERY_KEYS.map((key) => [key, defaultTabPagination()])
  );

/* ================= MAIN ADMIN PICKUP PAGE COMPONENT ================= */
const AdminPickupPage = () => {
  const { user } = useSelector((state) => state.auth);
  const canWrite = canAccess(user, "pickupManagement", "write");
  const [activeTab, setActiveTab] = useState("All Pickups");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [pickupFromDate, setPickupFromDate] = useState("");
  const [pickupToDate, setPickupToDate] = useState("");
  const [selectedCompany, setSelectedCompany] = useState('ALL');
  const [companiesList, setCompaniesList] = useState([]);
  const [pickups, setPickups] = useState([]);
  const [counts, setCounts] = useState({
    today: 0,
    future: 0,
    failed: 0,
    completed: 0,
    scheduled: 0,
    all: 0,
  });
  const [selectedPickupIds, setSelectedPickupIds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState(null);
  const [tabPagination, setTabPagination] = useState(buildInitialTabPagination);

  // Modal States
  const [selectedPickup, setSelectedPickup] = useState(null);
  const [isFailModalOpen, setIsFailModalOpen] = useState(false);
  const [isBulkFailModalOpen, setIsBulkFailModalOpen] = useState(false);

  const [refreshToken, setRefreshToken] = useState(0);
  const [completeSchedule, setCompleteSchedule] = useState(null);
  const [rescheduleSchedule, setRescheduleSchedule] = useState(null);
  const [viewOrdersPickup, setViewOrdersPickup] = useState(null);

  const isTodayTab = activeTab === "Today's Pickups";
  const isPendingTab = activeTab === "Pending Pickups";
  const isActionTab = isTodayTab || isPendingTab;

  const activeTabKey = ADMIN_TAB_TO_QUERY[activeTab] || "all";
  const activePagination = tabPagination[activeTabKey] || defaultTabPagination();
  const currentPage = activePagination.page;
  const perPage = activePagination.perPage;
  const totalPages = activePagination.total_pages || 1;
  const totalPickups = activePagination.total || 0;

  const setActiveTabPage = useCallback((page) => {
    setTabPagination((prev) => ({
      ...prev,
      [activeTabKey]: { ...prev[activeTabKey], page },
    }));
  }, [activeTabKey]);

  const setActiveTabPerPage = useCallback((nextPerPage) => {
    setTabPagination((prev) => ({
      ...prev,
      [activeTabKey]: { ...prev[activeTabKey], perPage: nextPerPage, page: 1 },
    }));
  }, [activeTabKey]);

  const resetAllTabPages = useCallback(() => {
    setTabPagination((prev) => {
      const next = { ...prev };
      PICKUP_TAB_QUERY_KEYS.forEach((key) => {
        next[key] = { ...next[key], page: 1 };
      });
      return next;
    });
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const prevFiltersRef = useRef({
    search: debouncedSearch,
    company: selectedCompany,
    from: pickupFromDate,
    to: pickupToDate,
  });

  useEffect(() => {
    const prev = prevFiltersRef.current;
    if (
      prev.search === debouncedSearch &&
      prev.company === selectedCompany &&
      prev.from === pickupFromDate &&
      prev.to === pickupToDate
    ) {
      return;
    }
    prevFiltersRef.current = {
      search: debouncedSearch,
      company: selectedCompany,
      from: pickupFromDate,
      to: pickupToDate,
    };
    resetAllTabPages();
  }, [debouncedSearch, selectedCompany, pickupFromDate, pickupToDate, resetAllTabPages]);

  useEffect(() => {
    let cancelled = false;

    const loadCounts = async () => {
      try {
        const res = await getAdminPickupsAPI({
          countsOnly: true,
          includeCompanies: true,
          companyId: selectedCompany,
          from: pickupFromDate || undefined,
          to: pickupToDate || undefined,
          tab: "all",
          page: 1,
          perPage: 1,
        });
        if (cancelled) return;
        if (res.counts) setCounts(res.counts);
        if (Array.isArray(res.users) && res.users.length > 0) {
          setCompaniesList(res.users);
        }
      } catch {
        if (!cancelled) {
          /* tab badges may stay stale; list fetch still works */
        }
      }
    };

    loadCounts();
    return () => {
      cancelled = true;
    };
  }, [selectedCompany, pickupFromDate, pickupToDate, refreshToken]);

  useEffect(() => {
    let cancelled = false;

    const loadPickups = async () => {
      try {
        setLoading(true);
        setListError(null);

        const res = await getAdminPickupsAPI({
          tab: activeTabKey,
          search: debouncedSearch || undefined,
          companyId: selectedCompany,
          from: pickupFromDate || undefined,
          to: pickupToDate || undefined,
          page: currentPage,
          perPage,
          includeCounts: false,
          includeCompanies: false,
        });

        if (cancelled) return;

        setPickups(res.data || []);
        const meta = res.meta?.pagination || { total: 0, total_pages: 1 };
        setTabPagination((prev) => ({
          ...prev,
          [activeTabKey]: {
            ...prev[activeTabKey],
            total: meta.total ?? 0,
            total_pages: meta.total_pages ?? 1,
          },
        }));
      } catch (err) {
        if (!cancelled) {
          setListError(err.message);
          toast.error(err.message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPickups();

    return () => {
      cancelled = true;
    };
  }, [
    activeTabKey,
    debouncedSearch,
    selectedCompany,
    pickupFromDate,
    pickupToDate,
    currentPage,
    perPage,
    refreshToken,
  ]);

  const refreshPickups = () => setRefreshToken((token) => token + 1);

  const getStatus = (item) => item.pickupStatus || item.status;

  const filteredPickups = pickups;

  const selectablePickups = filteredPickups.filter(
    (p) =>
      !p.isPickupSchedule &&
      p.pickupStatus !== "Completed" &&
      p.pickupStatus !== "Failed"
  );

  // Bulk Selection Handlers
  const handleSelectAll = (e) => {
  if (e.target.checked) {
    setSelectedPickupIds(selectablePickups.map(p => p._id));
  } else {
    setSelectedPickupIds([]);
  }
};

  const handleSelectRow = (id) => {
    if (selectedPickupIds.includes(id)) {
      setSelectedPickupIds(selectedPickupIds.filter(item => item !== id));
    } else {
      setSelectedPickupIds([...selectedPickupIds, id]);
    }
  };

  // Admin Action: Complete Pickup
  const handleCompletePickup = async (pickupId) => {
    try {
        await completePickupAPI(pickupId);

        toast.success("Pickup completed");

        refreshPickups();

    } catch (err) {
        toast.error(err.message);
    }
  };

  // Admin Action: Single Fail Modal
  const handleOpenFailModal = (pickup) => {
    setSelectedPickup(pickup);
    setIsFailModalOpen(true);
  };

  const handleConfirmFail = async (pickupId, reason) => {
    try {
        await failPickupAPI(
            pickupId,
            reason
        );

        toast.success("Pickup marked failed");

        refreshPickups();

        setIsFailModalOpen(false);
        setSelectedPickup(null);

    } catch (err) {
        toast.error(err.message);
    }
  };

  // Bulk Action: Complete
  const handleBulkComplete = async () => {
    try {
      await Promise.all(
        selectedPickupIds.map(id => completePickupAPI(id))
      );

      toast.success(`${selectedPickupIds.length} pickups completed`);

      setSelectedPickupIds([]);

      refreshPickups();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // Bulk Action: Fail
  const handleConfirmBulkFail = async (reason) => {
    try {
      await Promise.all(
        selectedPickupIds.map(id => failPickupAPI(id, reason))
      );

      toast.success(`${selectedPickupIds.length} pickups marked as failed`);

      setIsBulkFailModalOpen(false);

      setSelectedPickupIds([]);

      refreshPickups();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="w-full min-h-full max-w-full overflow-x-hidden bg-[#F8FAFC] p-2 sm:p-4 font-sans text-[#1E293B]">
      <div className="max-w-400 w-full mx-auto space-y-5">
        
        {/* Header & User Selector Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl shadow-sm border border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">Admin Pickup Control</h1>
              <span className="px-2.5 py-0.5 text-[10px] font-extrabold uppercase bg-indigo-100 text-indigo-700 rounded-full border border-indigo-200">
                Admin Privilege
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Select a company to view their pickups, or manage all seller dispatches
            </p>
          </div>

          {/* User Selection Dropdown & Bulk Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 p-1.5 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-500 pl-2">Company:</span>
              <select
                value={selectedCompany}
                onChange={(e) => {
                  const companyId = e.target.value;
                  setSelectedCompany(companyId);
                  setSelectedPickupIds([]);
                  if (companyId !== "ALL") {
                    setActiveTab("All Pickups");
                  }
                }}
                className="bg-white text-xs font-bold text-slate-800 py-1.5 px-3 rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 cursor-pointer min-w-[200px]"
              >
                <option value="ALL">All Companies</option>
                {companiesList.map((company) => (
                  <option
                    key={String(company.companyID || company.id)}
                    value={String(company.companyID || company.id)}
                  >
                    {company.name || company.companyName || company.companyID}
                  </option>
                ))}
              </select>
            </div>

            {/* Bulk actions for Today's and Pending tabs */}
            {canWrite && isActionTab && selectedPickupIds.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleBulkComplete}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm flex items-center gap-1.5"
                >
                  ✓ Complete ({selectedPickupIds.length})
                </button>
                <button
                  onClick={() => setIsBulkFailModalOpen(true)}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors shadow-sm flex items-center gap-1.5"
                >
                  ✕ Fail ({selectedPickupIds.length})
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Analytics Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Today's Pickups</p>
              <h3 className="text-2xl font-bold text-slate-800 mt-1">{counts.today}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg">
              📦
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Future Pickups</p>
              <h3 className="text-2xl font-bold text-slate-800 mt-1">{counts.future}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-lg">
              📅
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Failed Pickups</p>
              <h3 className="text-2xl font-bold text-rose-600 mt-1">{counts.failed}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center text-lg">
              ⚠️
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase">Completed</p>
              <h3 className="text-2xl font-bold text-emerald-600 mt-1">{counts.completed}</h3>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg">
              ✅
            </div>
          </div>
        </div>

        {/* Tab Selection & Search Header with Status-based Badge Counts */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-3 rounded-xl shadow-sm border border-slate-100 overflow-visible">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0 overflow-visible">
            <OrderDateRangePicker
              fromDate={pickupFromDate}
              toDate={pickupToDate}
              emptyLabel="Pickup date range"
              ariaLabel="Pickup date range"
              dropdownAlign="start"
              className="w-full sm:w-auto"
              onChange={({ from, to }) => {
                setPickupFromDate(from || "");
                setPickupToDate(to || "");
              }}
            />
            {(pickupFromDate || pickupToDate) && (
              <button
                type="button"
                onClick={() => {
                  setPickupFromDate("");
                  setPickupToDate("");
                }}
                className="text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-lg transition-colors"
              >
                Clear dates
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {["Today's Pickups", "Pending Pickups", "Future Pickups", "Failed Pickups", "Completed Pickups", "All Pickups"].map((tab) => {
              const isActive = activeTab === tab;
              const count =
                tab === "Today's Pickups" ? counts.today :
                tab === "Pending Pickups" ? counts.scheduled :
                tab === "Future Pickups" ? counts.future :
                tab === "Failed Pickups" ? counts.failed :
                tab === "Completed Pickups" ? counts.completed :
                counts.all ?? totalPickups;

              return (
                <button
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab);
                    setSelectedPickupIds([]);
                  }}
                  className={`px-4 py-2 text-xs font-bold rounded-lg border transition-all flex items-center gap-2 ${
                    isActive
                      ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{tab}</span>
                  <span className={`px-2 py-0.5 text-[10px] rounded-full font-bold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="w-full sm:w-64">
            <input
              type="text"
              placeholder="Search by Order ID, AWB, Company, or Courier..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
            />
          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-xl shadow-sm border border-slate-100 responsive-table-wrap">
          <table className="w-full text-left border-collapse table-auto">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/50">
                {/* Show Checkbox Column Header for actionable tabs */}
                {isActionTab && (
                  <th className="p-4 w-12 text-center">
                    <input
                      type="checkbox"
                      onChange={handleSelectAll}
                       checked={
    selectablePickups.length > 0 &&
    selectedPickupIds.length === selectablePickups.length
  }
                      className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                )}
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">Order / AWB</th>
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">Courier</th>
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">Seller & Location</th>
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">Pickup Date</th>
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">No. of Boxes</th>
                <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">Status</th>
                {/* Show Admin Actions Header for actionable tabs */}
                {isActionTab && (
                  <th className="p-3.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase text-right">Admin Actions</th>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 text-[13px] font-medium text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={isActionTab ? 8 : 6} className="p-8 text-center text-slate-400 font-medium">
                    Loading pickups…
                  </td>
                </tr>
              ) : listError ? (
                <tr>
                  <td colSpan={isActionTab ? 8 : 6} className="p-8 text-center text-rose-500 font-medium">
                    {listError}
                  </td>
                </tr>
              ) : filteredPickups.length === 0 ? (
                <tr>
                  <td colSpan={isActionTab ? 8 : 6} className="p-8 text-center text-slate-400 font-medium">
                    {selectedCompany !== "ALL"
                      ? `No pickups found for this company in "${activeTab}". Try the "All Pickups" or "Completed Pickups" tab.`
                      : "No matching pickup records found."}
                  </td>
                </tr>
              ) : (
                filteredPickups.map((pickup) => {
                  const isChecked = selectedPickupIds.includes(pickup._id);
                  const currentStatus = getStatus(pickup);
                  const isTerminalStatus = currentStatus === 'Completed' || currentStatus === 'Failed';

                  return (
                    <tr key={pickup._id} className={`hover:bg-slate-50/80 transition-colors ${isChecked ? 'bg-indigo-50/20' : ''}`}>
                      
                      {/* Checkbox for actionable tabs */}
                      {isActionTab && (
                        <td className="p-4 text-center">
                          <input
                            type="checkbox"
                            disabled={
    pickup.isPickupSchedule ||
    pickup.pickupStatus === "Completed" ||
    pickup.pickupStatus === "Failed"
  }
                            checked={isChecked}
                            onChange={() => handleSelectRow(pickup._id)}
                            className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                      )}

                      {/* Order / AWB */}
                      <td className="p-3.5">
                        {pickup.hasMultipleOrders ? (
                          <button
                            type="button"
                            onClick={() => setViewOrdersPickup(pickup)}
                            className="text-left group"
                          >
                            <div className="font-bold text-indigo-700 group-hover:underline">
                              {pickup.orderCount} orders
                            </div>
                            <div className="text-xs text-slate-500">Click to view all orders</div>
                          </button>
                        ) : pickup.isPickupSchedule ? (
                          pickup.externalOrderId ? (
                            <>
                              <div className="font-bold text-slate-800">
                                #{pickup.externalOrderId}
                              </div>
                              <div className="font-mono text-xs text-indigo-600 font-semibold">
                                {pickup.awbNumber || "No AWB"}
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="font-bold text-indigo-700">
                                {pickup.scheduleId}
                              </div>
                              <div className="text-xs text-slate-500">No order yet</div>
                            </>
                          )
                        ) : (
                          <>
                            <div className="font-bold text-slate-800">#{pickup.externalOrderId || pickup.orderId}</div>
                            <div className="font-mono text-xs text-indigo-600 font-semibold">{pickup.awbNumber || 'No AWB'}</div>
                          </>
                        )}
                      </td>

                      {/* Courier */}
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-800">{pickup.courierName}</div>
                        <div className="text-xs text-slate-400">{pickup.contactPhone}</div>
                      </td>

                      {/* Seller & Location */}
                      <td className="p-3.5">
                        <div className="font-bold text-slate-800">
                          {pickup.companyName ||
                            pickup.userId?.companyName ||
                            pickup.consignorName ||
                            "—"}
                        </div>
                        <div className="text-xs text-slate-500">{pickup.pickupLocation}</div>
                      </td>

                      {/* Date */}
                      <td className="p-3.5 font-mono text-slate-700 flex flex-col">
                        <span>
                          {formatDisplayDate(pickup.pickupDate)}
                        </span>
                        <span>
                          {pickup.pickupTime || 'N/A'}
                        </span>
                      </td>

                      {/* No. of Boxes */}
                      <td className="p-3.5 text-center">
                        <PickupBoxesCell pickup={pickup} />
                      </td>

                      {/* Status Badge */}
                      <td className="p-3.5">
                        <span className={`px-2.5 py-1 text-xs font-bold rounded-full border ${
                          currentStatus === 'Completed' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                          currentStatus === 'Failed' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                          currentStatus === 'Future' ? 'bg-indigo-100 text-indigo-800 border-indigo-200' :
                          'bg-amber-100 text-amber-800 border-amber-200'
                        }`}>
                          {pickup.isPickupSchedule &&
                          currentStatus === "Completed" &&
                          pickup.failureReason
                            ? "Order Created"
                            : currentStatus || "Scheduled"}
                        </span>
                        {pickup.failureReason && (
                          <p className="text-[11px] text-rose-500 mt-1 max-w-xs truncate" title={pickup.failureReason}>
                            Reason: {pickup.failureReason}
                          </p>
                        )}
                      </td>

                      {/* Admin Controls for actionable tabs */}
                      {canWrite && isActionTab && (
                        <td className="p-3.5 text-right whitespace-nowrap">
                          {!isTerminalStatus && pickup.isPickupSchedule ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setCompleteSchedule(pickup)}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition-colors"
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                onClick={() => setRescheduleSchedule(pickup)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-colors"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await cancelPickupScheduleAPI(pickup._id);
                                    toast.success("Pickup schedule cancelled");
                                    refreshPickups();
                                  } catch (err) {
                                    toast.error(err.message);
                                  }
                                }}
                                className="px-2.5 py-1 text-rose-600 font-bold text-xs rounded-lg transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : !isTerminalStatus ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleCompletePickup(pickup._id)}
                                className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs rounded-lg transition-colors"
                              >
                                ✓ Complete
                              </button>

                              <button
                                onClick={() => handleOpenFailModal(pickup)}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs rounded-lg transition-colors"
                              >
                                ✕ Fail
                              </button>
                            </div>
                          ) : null}
                        </td>
                      )}

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row justify-between items-center bg-white border border-slate-100 p-4 rounded-xl gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-slate-500">Rows per page:</span>
            <select
              value={perPage}
              onChange={(e) => setActiveTabPerPage(Number(e.target.value))}
              className="bg-slate-50 border border-gray-200 text-slate-700 font-bold text-xs rounded-lg py-1.5 px-2.5"
            >
              <option value={20}>20</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span className="text-xs text-slate-400">
              Page {currentPage} of {totalPages} ({totalPickups} pickups)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTabPage(Math.max(currentPage - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg border border-gray-200 text-slate-400 disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setActiveTabPage(Math.min(currentPage + 1, totalPages))}
              disabled={currentPage === totalPages || totalPickups === 0}
              className="p-2 rounded-lg border border-gray-200 text-slate-400 disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

      </div>

      <CompletePickupOrdersDialog
        open={Boolean(completeSchedule)}
        onClose={() => setCompleteSchedule(null)}
        user={user}
        isAdmin={true}
        companiesList={companiesList}
        pickupSchedule={completeSchedule}
        onSuccess={() => {
          setCompleteSchedule(null);
          refreshPickups();
        }}
      />

      <PickupScheduleOrdersDialog
        open={Boolean(viewOrdersPickup)}
        pickup={viewOrdersPickup}
        onClose={() => setViewOrdersPickup(null)}
      />

      <ReschedulePickupScheduleModal
        isOpen={Boolean(rescheduleSchedule)}
        schedule={rescheduleSchedule}
        onClose={() => setRescheduleSchedule(null)}
        onConfirm={async (payload) => {
          try {
            await reschedulePickupScheduleAPI(rescheduleSchedule._id, payload);
            toast.success("Pickup rescheduled");
            setRescheduleSchedule(null);
            refreshPickups();
          } catch (err) {
            toast.error(err.message);
          }
        }}
      />

      {/* Single Fail Modal */}
      <FailPickupModal
        isOpen={isFailModalOpen}
        onClose={() => { setIsFailModalOpen(false); setSelectedPickup(null); }}
        pickup={selectedPickup}
        onConfirmFail={handleConfirmFail}
      />

      {/* Bulk Fail Modal */}
      <BulkFailPickupModal
        isOpen={isBulkFailModalOpen}
        onClose={() => setIsBulkFailModalOpen(false)}
        selectedCount={selectedPickupIds.length}
        onConfirmBulkFail={handleConfirmBulkFail}
      />
    </div>
  );
};

export default AdminPickupPage;