import { useEffect, useMemo, useRef, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Search,
  IndianRupee,
  Upload,
  Save,
  History,
  Trash2,
} from "lucide-react";
import { getCompanySelector } from "../api/companyAPI";
import {
  previewBillingInvoiceAPI,
  previewBillingInvoiceFromExcelAPI,
  exportBillingInvoicePdfAPI,
  exportBillingInvoiceExcelAPI,
  saveBillingInvoiceAPI,
  listBillingInvoiceHistoryAPI,
  downloadSavedBillingInvoicePdfAPI,
  downloadSavedBillingInvoiceExcelAPI,
  deleteSavedBillingInvoiceAPI,
  downloadBillingInvoiceUploadTemplateAPI,
} from "../api/billingAPI";
import { toast } from "../utils/toast";
import { useSelector } from "react-redux";
import { canAccess } from "../utils/permissions";
import {
  parseAwbsFromUploadFile,
  updateInvoiceLine,
  updateLineChargeField,
  recalculateInvoiceTotals,
  clearAutoFuelOverride,
  numericInputValue,
  parseOptionalNumber,
  lineAmountInputValue,
} from "../utils/billingInvoiceHelpers";
import { resolveStateCode } from "../utils/indianStateCodes";

const formatMoney = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const cellInput =
  "w-full min-w-[4.5rem] rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500/30";

const currentBillingMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const InvoiceGenerationPage = () => {
  const { user } = useSelector((state) => state.auth);
  const canWrite = canAccess(user, "invoiceGeneration", "write");
  const fileInputRef = useRef(null);
  const excelFileInputRef = useRef(null);

  const [method, setMethod] = useState("awb");
  const [companies, setCompanies] = useState([]);
  const [companyID, setCompanyID] = useState("");
  const [awbText, setAwbText] = useState("");
  const [awbLoading, setAwbLoading] = useState(false);
  const [excelLoading, setExcelLoading] = useState(false);
  const [exporting, setExporting] = useState("");
  const [awbInvoice, setAwbInvoice] = useState(null);
  const [excelInvoice, setExcelInvoice] = useState(null);
  const [excelFile, setExcelFile] = useState(null);
  const [excelUploadErrors, setExcelUploadErrors] = useState([]);
  const [uploadingAwbs, setUploadingAwbs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [historyMonth, setHistoryMonth] = useState(currentBillingMonth);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyExporting, setHistoryExporting] = useState("");
  const rateRecalcTimer = useRef(null);

  const invoice = method === "awb" ? awbInvoice : excelInvoice;
  const setInvoice = method === "awb" ? setAwbInvoice : setExcelInvoice;

  const rovEnabledForCompany =
    Number(invoice?.profile?.rovPercent ?? 0) > 0 || Boolean(invoice?.profile?.rovIncluded);

  const applyRateRecalculation = async (draftInvoice) => {
    if (!companyID || !draftInvoice?.lines?.length) return;
    try {
      const res = await previewBillingInvoiceAPI({
        companyID,
        invoice: clearAutoFuelOverride(draftInvoice),
        recalculateRates: true,
      });
      if (draftInvoice.generationMethod === "excel") {
        setExcelInvoice(res.data);
      } else {
        setAwbInvoice(res.data);
      }
    } catch (error) {
      toast.error(error.message || "Failed to recalculate rates from Rate Management");
    }
  };

  const scheduleRateRecalculation = (draftInvoice) => {
    if (!draftInvoice?.lines?.length) return;
    clearTimeout(rateRecalcTimer.current);
    rateRecalcTimer.current = setTimeout(() => {
      applyRateRecalculation(draftInvoice);
    }, 450);
  };

  const loadHistory = async (month) => {
    try {
      setHistoryLoading(true);
      const res = await listBillingInvoiceHistoryAPI(month);
      setHistoryRows(res.data || []);
    } catch (error) {
      setHistoryRows([]);
      toast.error(error.message || "Failed to load invoice history");
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadHistory(historyMonth);
  }, [historyMonth]);

  useEffect(() => {
    getCompanySelector()
      .then((res) => {
        const list = res.companies || res.data?.companies || res.data || [];
        setCompanies(Array.isArray(list) ? list : []);
      })
      .catch((error) => toast.error(error.message || "Failed to load companies"));
  }, []);

  useEffect(() => {
    return () => clearTimeout(rateRecalcTimer.current);
  }, []);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.companyID === companyID),
    [companies, companyID]
  );

  const billToGstin = String(
    invoice?.company?.gstin || selectedCompany?.gstin || ""
  ).trim();

  const exportPayload = useMemo(() => {
    if (!companyID) return null;
    if (method === "excel" && excelInvoice?.lines?.length) {
      return { companyID, invoice: excelInvoice };
    }
    if (method === "awb" && awbInvoice?.lines?.length) {
      return { companyID, invoice: awbInvoice };
    }
    if (method === "awb") {
      return { companyID, awbText };
    }
    return null;
  }, [companyID, method, awbInvoice, excelInvoice, awbText]);

  const handlePreview = async () => {
    if (!canWrite) {
      toast.error("You do not have permission to generate invoices.");
      return;
    }
    if (!companyID) {
      toast.validation("Select a company");
      return;
    }
    if (!String(awbText || "").trim()) {
      toast.validation("Enter or upload at least one AWB number");
      return;
    }

    try {
      setAwbLoading(true);
      const res = await previewBillingInvoiceAPI({ companyID, awbText });
      setAwbInvoice(res.data);
      if (!res.data?.lines?.length) {
        toast.warning("No invoice lines generated. Check warnings below.");
      } else {
        const warnCount = res.data.errors?.length || 0;
        if (warnCount > 0) {
          toast.warning(
            `${warnCount} AWB(s) could not be loaded — blank rows were added for missing AWBs.`
          );
        }
        toast.success(
          `Calculated ${res.data.lines.length} row(s). Rates use company slabs, zone, and weight from Rate Management.`
        );
      }
    } catch (error) {
      setAwbInvoice(null);
      toast.error(error.message || "Failed to calculate invoice");
    } finally {
      setAwbLoading(false);
    }
  };

  const handleExcelPreview = async () => {
    if (!canWrite) {
      toast.error("You do not have permission to generate invoices.");
      return;
    }
    if (!companyID) {
      toast.validation("Select a company");
      return;
    }
    if (!excelFile) {
      toast.validation("Upload an Excel invoice sheet (.xlsx or .xls)");
      return;
    }

    try {
      setExcelLoading(true);
      setExcelUploadErrors([]);
      const res = await previewBillingInvoiceFromExcelAPI(companyID, excelFile);
      setExcelInvoice(res.data);
      setExcelUploadErrors(res.data?.errors || []);
      if (!res.data?.lines?.length) {
        toast.warning("No invoice lines generated. Check warnings below.");
      } else {
        const warnCount = res.data.errors?.length || 0;
        if (warnCount > 0) {
          toast.warning(`${warnCount} row(s) were skipped due to validation errors.`);
        }
        toast.success(
          `Calculated ${res.data.lines.length} row(s) from Excel using Rate Management (DOC charges from system).`
        );
      }
    } catch (error) {
      setExcelInvoice(null);
      setExcelUploadErrors(error.errors || []);
      toast.error(error.message || "Failed to build invoice from Excel");
    } finally {
      setExcelLoading(false);
    }
  };

  const handleExcelFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const name = file.name.toLowerCase();
    if (!name.endsWith(".xlsx") && !name.endsWith(".xls")) {
      toast.validation("Please upload an Excel file (.xlsx or .xls)");
      return;
    }

    setExcelFile(file);
    setExcelInvoice(null);
    setExcelUploadErrors([]);
    toast.success(`Selected ${file.name}`);
  };

  const handleAwbFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    try {
      setUploadingAwbs(true);
      const awbs = await parseAwbsFromUploadFile(file);
      if (!awbs.length) {
        toast.validation("No AWB numbers found in file");
        return;
      }
      setAwbText(awbs.join("\n"));
      setAwbInvoice(null);
      toast.success(`Loaded ${awbs.length} AWB(s) from file`);
    } catch (error) {
      toast.error(error.message || "Failed to read AWB file");
    } finally {
      setUploadingAwbs(false);
    }
  };

  const updateMeta = (field, value) => {
    setInvoice((prev) =>
      prev
        ? {
            ...prev,
            invoiceMeta: { ...(prev.invoiceMeta || {}), [field]: value },
          }
        : prev
    );
  };

  const updateCompanyField = (field, value) => {
    setInvoice((prev) => {
      if (!prev) return prev;
      const company = { ...(prev.company || {}), [field]: value };
      if (field === "state") {
        company.stateCode = resolveStateCode(value);
      }
      return { ...prev, company };
    });
  };

  const handleExportPdf = async () => {
    if (!exportPayload?.invoice?.lines?.length) {
      toast.validation("Run preview first to generate invoice lines");
      return;
    }
    try {
      setExporting("pdf");
      await exportBillingInvoicePdfAPI(exportPayload);
      toast.success("PDF invoice downloaded");
    } catch (error) {
      toast.error(error.message || "PDF export failed");
    } finally {
      setExporting("");
    }
  };

  const handleSaveInvoice = async () => {
    if (!exportPayload?.invoice?.lines?.length) {
      toast.validation("Run preview first to generate invoice lines");
      return;
    }
    if (!exportPayload.invoice.invoiceMeta?.invoiceNumber?.trim()) {
      toast.validation("Invoice number is required before saving");
      return;
    }
    try {
      setSaving(true);
      const res = await saveBillingInvoiceAPI(exportPayload);
      toast.success("Invoice saved to history");
      const savedMonth = res.data?.billingMonth;
      if (savedMonth && savedMonth !== historyMonth) {
        setHistoryMonth(savedMonth);
      } else {
        loadHistory(historyMonth);
      }
    } catch (error) {
      toast.error(error.message || "Failed to save invoice");
    } finally {
      setSaving(false);
    }
  };

  const handleHistoryPdf = async (id) => {
    try {
      setHistoryExporting(`pdf-${id}`);
      await downloadSavedBillingInvoicePdfAPI(id);
    } catch (error) {
      toast.error(error.message || "PDF download failed");
    } finally {
      setHistoryExporting("");
    }
  };

  const handleHistoryExcel = async (id) => {
    try {
      setHistoryExporting(`excel-${id}`);
      await downloadSavedBillingInvoiceExcelAPI(id);
    } catch (error) {
      toast.error(error.message || "Excel download failed");
    } finally {
      setHistoryExporting("");
    }
  };

  const handleDeleteHistory = async (row) => {
    const label = row.invoiceNumber || row._id;
    if (!window.confirm(`Delete saved invoice ${label}? This cannot be undone.`)) {
      return;
    }
    try {
      setHistoryExporting(`delete-${row._id}`);
      await deleteSavedBillingInvoiceAPI(row._id);
      toast.success("Saved invoice deleted");
      loadHistory(historyMonth);
    } catch (error) {
      toast.error(error.message || "Failed to delete saved invoice");
    } finally {
      setHistoryExporting("");
    }
  };

  const handleExportExcel = async () => {
    if (!exportPayload?.invoice?.lines?.length) {
      toast.validation("Run preview first to generate invoice lines");
      return;
    }
    try {
      setExporting("excel");
      await exportBillingInvoiceExcelAPI(exportPayload);
      toast.success("Excel invoice downloaded");
    } catch (error) {
      toast.error(error.message || "Excel export failed");
    } finally {
      setExporting("");
    }
  };

  const setFuelSurcharge = (value) => {
    const amount = parseOptionalNumber(value);
    setInvoice((prev) =>
      recalculateInvoiceTotals({
        ...prev,
        totals: {
          ...(prev.totals || {}),
          fuelSurcharge: amount === null ? 0 : amount,
          fuelSurchargeManual: true,
        },
      })
    );
  };

  const setFuelPercent = (value) => {
    const pct = parseOptionalNumber(value);
    const resolved = pct === null ? 0 : pct;
    setInvoice((prev) =>
      recalculateInvoiceTotals({
        ...prev,
        profile: { ...(prev.profile || {}), fuelSurchargePercent: resolved },
        totals: {
          ...(prev.totals || {}),
          fuelSurchargePercent: resolved,
          fuelSurchargeManual: false,
        },
      })
    );
  };

  const updateMetaAndRecalc = (field, value) => {
    const parsed = parseOptionalNumber(value);
    setInvoice((prev) =>
      recalculateInvoiceTotals({
        ...prev,
        invoiceMeta: {
          ...(prev.invoiceMeta || {}),
          [field]: parsed === null ? 0 : parsed,
        },
      })
    );
  };

  const taxInvoiceEnabled = Boolean(
    invoice?.invoiceMeta?.applyTaxInvoice ??
      ((invoice?.invoiceMeta?.cgstPercent ?? 0) > 0 ||
        (invoice?.invoiceMeta?.sgstPercent ?? 0) > 0)
  );

  const setTaxInvoiceEnabled = (enabled) => {
    setInvoice((prev) => {
      if (!prev) return prev;
      const prevCgst = prev.invoiceMeta?.cgstPercent ?? 9;
      const prevSgst = prev.invoiceMeta?.sgstPercent ?? 9;
      return recalculateInvoiceTotals({
        ...prev,
        invoiceMeta: {
          ...(prev.invoiceMeta || {}),
          applyTaxInvoice: enabled,
          cgstPercent: enabled ? (prevCgst > 0 ? prevCgst : 9) : 0,
          sgstPercent: enabled ? (prevSgst > 0 ? prevSgst : 9) : 0,
        },
      });
    });
  };

  const inputClass =
    "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500";

  const renderInvoiceActions = ({ onPreview, previewLoading, previewLabel }) => (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={onPreview}
        disabled={previewLoading}
        className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold disabled:opacity-50"
      >
        <Search size={16} />
        {previewLoading ? "Working..." : previewLabel}
      </button>
      {canWrite && (
        <>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-sm font-bold disabled:opacity-50"
          >
            <FileText size={16} />
            {exporting === "pdf" ? "Exporting..." : "Download PDF"}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold disabled:opacity-50"
          >
            <FileSpreadsheet size={16} />
            {exporting === "excel" ? "Exporting..." : "Download Excel"}
          </button>
          <button
            type="button"
            onClick={handleSaveInvoice}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold disabled:opacity-50"
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Invoice"}
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1B2B4B]">Invoice Generation</h1>
        <p className="text-sm text-slate-500 mt-1">
          {canWrite
            ? "Choose how to build the tax invoice: calculate from AWBs and Rate Management, or import line items directly from an Excel sheet."
            : "You have read-only access. View and download saved invoices below."}
        </p>
      </div>

      {canWrite && (
      <>
      <div className="flex flex-wrap gap-2 p-1 bg-slate-100 rounded-2xl w-fit">
        <button
          type="button"
          onClick={() => setMethod("awb")}
          className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-colors ${
            method === "awb"
              ? "bg-white text-indigo-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Generate Invoice by AWB
        </button>
        <button
          type="button"
          onClick={() => setMethod("excel")}
          className={`px-4 py-2.5 rounded-xl text-sm font-bold transition-colors ${
            method === "excel"
              ? "bg-white text-indigo-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Generate Invoice by Excel Upload
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="max-w-xl">
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
            Company
          </label>
          <select
            value={companyID}
            onChange={(e) => {
              setCompanyID(e.target.value);
              setAwbInvoice(null);
              setExcelInvoice(null);
            }}
            className={inputClass}
          >
            <option value="">Select company</option>
            {companies.map((company) => (
              <option key={company.companyID} value={company.companyID}>
                {company.companyName} ({company.companyID})
              </option>
            ))}
          </select>
        </div>

        {method === "awb" && (
          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-bold text-slate-500 uppercase">
                  AWB Numbers
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.csv,.xlsx,.xls"
                    className="hidden"
                    onChange={handleAwbFile}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingAwbs}
                    className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                  >
                    <Upload size={14} />
                    {uploadingAwbs ? "Reading..." : "Upload AWB list"}
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={awbText}
                onChange={(e) => setAwbText(e.target.value)}
                placeholder="Paste AWBs separated by comma, space, or new line — or upload .txt / .csv / .xlsx"
                className={inputClass}
              />
              <p className="text-xs text-slate-500 mt-2">
                Rates are calculated from Rate Management using each AWB&apos;s order data.
              </p>
            </div>
            {renderInvoiceActions({
              onPreview: handlePreview,
              previewLoading: awbLoading,
              previewLabel: "Preview Invoice",
            })}
          </div>
        )}

        {method === "excel" && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Invoice Excel sheet
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={excelFileInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleExcelFile}
                />
                <button
                  type="button"
                  onClick={() => excelFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Upload size={16} />
                  Choose Excel file
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadBillingInvoiceUploadTemplateAPI().catch((err) =>
                      toast.error(err.message || "Failed to download template")
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 border border-indigo-200 bg-indigo-50 rounded-xl text-sm font-bold text-indigo-700 hover:bg-indigo-100"
                >
                  <FileSpreadsheet size={16} />
                  Download Template
                </button>
                {excelFile && (
                  <span className="text-sm text-slate-600 truncate max-w-md">
                    {excelFile.name}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Use the standard header row: Sr. No., Date, Company Name, Courier Partner,{" "}
                <strong>AWB No.</strong>, <strong>Destination</strong>, optional <strong>PINCODE</strong>,
                No of Pieces,{" "}
                <strong>MOD</strong> (SUF/AIR/PRIME — defaults to surface if blank),{" "}
                <strong>Actual Weight</strong>, VOLUME (optional kg; text like DONE is ignored), Invoice
                Value,{" "}
                PREPAID/COD, ODA Amount, Remarks. ROV and DOC are calculated from Rate Management
                (ROV column in the sheet is ignored).
              </p>
            </div>
            {renderInvoiceActions({
              onPreview: handleExcelPreview,
              previewLoading: excelLoading,
              previewLabel: "Build invoice from Excel",
            })}
            {excelUploadErrors.length > 0 && (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
                <h3 className="text-sm font-bold text-amber-900 mb-2">Upload errors</h3>
                <ul className="text-sm text-amber-800 space-y-1 max-h-48 overflow-y-auto">
                  {excelUploadErrors.map((err, idx) => (
                    <li key={`${err.awb || "row"}-${idx}`}>
                      {err.awb ? (
                        <>
                          <strong>{err.awb}</strong>: {err.message}
                        </>
                      ) : (
                        err.message
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {invoice && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#1B2B4B]">TAX INVOICE</h2>
                <p className="text-xs text-slate-500">
                  Air Express Courier header/footer are fixed on PDF. Edit Bill To and line items below.
                  {invoice.generationMethod === "excel" && (
                    <span className="block mt-1 text-indigo-600 font-medium">
                      Excel upload — freight, ROV, and DOC are calculated from Rate Management using
                      sheet weight, mode, and location.
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right text-sm text-slate-500">
                <div>AWBs requested: {invoice.awbCount}</div>
                <div>Billable lines: {invoice.lineCount}</div>
                <div>Errors: {invoice.errorCount}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
              <div className="md:col-span-3 text-xs font-bold text-slate-600 uppercase">
                Bill To
              </div>
              <div>
                <label className="text-xs text-slate-500">Bill To (name)</label>
                <input
                  className={inputClass}
                  value={invoice.company?.companyName || ""}
                  onChange={(e) => updateCompanyField("companyName", e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Company ID</label>
                <input
                  className={inputClass}
                  value={invoice.company?.companyID || ""}
                  onChange={(e) => updateCompanyField("companyID", e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-slate-500">Address</label>
                <input
                  className={inputClass}
                  value={invoice.company?.address || ""}
                  onChange={(e) => updateCompanyField("address", e.target.value)}
                />
              </div>
              {billToGstin ? (
                <div>
                  <label className="text-xs text-slate-500">GSTIN</label>
                  <input
                    className={`${inputClass} bg-slate-50 cursor-default`}
                    readOnly
                    value={billToGstin}
                    title="From company registration details"
                  />
                </div>
              ) : null}
              <div>
                <label className="text-xs text-slate-500">State</label>
                <input
                  className={inputClass}
                  value={invoice.company?.state || ""}
                  onChange={(e) => updateCompanyField("state", e.target.value)}
                  placeholder="e.g. UTTAR PRADESH"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  State code (auto): {invoice.company?.stateCode || "—"}
                </p>
              </div>
              <div>
                <label className="text-xs text-slate-500">Invoice No</label>
                <input
                  className={inputClass}
                  value={invoice.invoiceMeta?.invoiceNumber || ""}
                  onChange={(e) => updateMeta("invoiceNumber", e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Invoice Date</label>
                <input
                  type="date"
                  className={inputClass}
                  value={invoice.invoiceMeta?.invoiceDate || ""}
                  onChange={(e) => updateMeta("invoiceDate", e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Bill Period From</label>
                <input
                  className={inputClass}
                  placeholder="01/08"
                  value={invoice.invoiceMeta?.billPeriodFrom || ""}
                  onChange={(e) => updateMeta("billPeriodFrom", e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Bill Period To</label>
                <input
                  className={inputClass}
                  placeholder="31/08"
                  value={invoice.invoiceMeta?.billPeriodTo || ""}
                  onChange={(e) => updateMeta("billPeriodTo", e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <label className="text-xs text-slate-500">Remarks</label>
                <input
                  className={inputClass}
                  value={invoice.invoiceMeta?.remarks || ""}
                  onChange={(e) => updateMeta("remarks", e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Order lines total</div>
                <input
                  type="number"
                  readOnly
                  className={`${inputClass} bg-slate-100 cursor-default`}
                  value={
                    invoice.totals?.linesSubtotal ?? invoice.totals?.subtotalBeforeFuel ?? ""
                  }
                />
              </div>
              <div className="rounded-xl bg-slate-50 p-3 space-y-2">
                <div className="text-xs text-slate-500">Fuel surcharge</div>
                <div className="flex gap-2 items-center">
                  <input
                    type="number"
                    className={inputClass}
                    value={numericInputValue(invoice.totals?.fuelSurchargePercent)}
                    onChange={(e) => setFuelPercent(e.target.value)}
                    title="Fuel % on order lines total"
                  />
                  <span className="text-xs text-slate-500 shrink-0">%</span>
                </div>
                <input
                  type="number"
                  className={inputClass}
                  value={numericInputValue(invoice.totals?.fuelSurcharge)}
                  onChange={(e) => setFuelSurcharge(e.target.value)}
                  title="Override fuel amount (optional)"
                />
                <p className="text-[10px] text-slate-400">
                  Auto: {invoice.totals?.fuelSurchargePercent ?? 0}% on order lines total
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    checked={taxInvoiceEnabled}
                    onChange={(e) => setTaxInvoiceEnabled(e.target.checked)}
                  />
                  Tax Invoice (apply CGST / SGST)
                </label>
                <div className="text-xs text-slate-500">CGST / SGST %</div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    className={inputClass}
                    value={numericInputValue(
                      invoice.invoiceMeta?.cgstPercent ?? invoice.totals?.cgstPercent
                    )}
                    disabled={!taxInvoiceEnabled}
                    onChange={(e) => updateMetaAndRecalc("cgstPercent", e.target.value)}
                  />
                  <input
                    type="number"
                    className={inputClass}
                    value={numericInputValue(
                      invoice.invoiceMeta?.sgstPercent ?? invoice.totals?.sgstPercent
                    )}
                    disabled={!taxInvoiceEnabled}
                    onChange={(e) => updateMetaAndRecalc("sgstPercent", e.target.value)}
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Tax: {formatMoney(invoice.totals?.cgstAmount)} /{" "}
                  {formatMoney(invoice.totals?.sgstAmount)}
                </p>
              </div>
              <div className="rounded-xl bg-indigo-50 p-3 border border-indigo-100">
                <div className="text-xs text-indigo-700 flex items-center gap-1">
                  <IndianRupee size={12} /> Bill amount
                </div>
                <input
                  type="number"
                  readOnly
                  className={`${inputClass} bg-indigo-50/80 font-bold text-indigo-900 cursor-default`}
                  value={invoice.totals?.billAmount ?? ""}
                />
              </div>
            </div>
          </div>

          {!rovEnabledForCompany && (
            <p className="text-xs text-slate-500">
              ROV is 0% for this company in Rate Management — ROV column stays zero until you set
              ROV (%) on the Rate Management page.
            </p>
          )}

          <div className="bg-white rounded-2xl border border-slate-100 overflow-x-auto">
            <table className="min-w-full text-[15px] leading-snug">
              <thead className="bg-slate-50 text-left text-[13px]">
                <tr>
                  <th className="px-2 py-2.5 font-bold">SR.</th>
                  <th className="px-2 py-2.5 font-bold">AWB</th>
                  <th className="px-2 py-2.5 font-bold">Invoice No.</th>
                  <th className="px-2 py-2.5 font-bold">DATE</th>
                  <th className="px-2 py-2 font-bold">DES</th>
                  <th className="px-2 py-2 font-bold">MODE</th>
                  <th className="px-2 py-2 font-bold">PCS</th>
                  <th className="px-2 py-2 font-bold">ROV</th>
                  <th className="px-2 py-2 font-bold">DOC</th>
                  <th className="px-2 py-2 font-bold">ODA</th>
                  <th className="px-2 py-2 font-bold">WEIGHT</th>
                  <th className="px-2 py-2 font-bold" title="Freight + ROV + DOC + ODA">
                    AMT
                  </th>
                </tr>
              </thead>
              <tbody>
                {(invoice.lines || []).map((line, index) => (
                  <tr
                    key={`${line.awbNumber}-${index}`}
                    className={`border-t border-slate-100 align-top ${
                      line.missingAwb ? "bg-amber-50/80" : ""
                    }`}
                  >
                    <td className="px-2 py-2">{index + 1}</td>
                    <td className="px-2 py-2">
                      <input
                        className={cellInput}
                        value={line.awbNumber || ""}
                        readOnly={line.missingAwb}
                        onChange={(e) =>
                          setInvoice((prev) => updateInvoiceLine(prev, index, { awbNumber: e.target.value }))
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={cellInput}
                        value={line.rowInvoiceNo ?? ""}
                        placeholder="Optional"
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateInvoiceLine(prev, index, { rowInvoiceNo: e.target.value })
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={cellInput}
                        value={line.bookingDate || ""}
                        onChange={(e) =>
                          setInvoice((prev) => updateInvoiceLine(prev, index, { bookingDate: e.target.value }))
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={cellInput}
                        value={line.destination || ""}
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateInvoiceLine(prev, index, { destination: e.target.value })
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        className={cellInput}
                        value={line.mode || ""}
                        onChange={(e) => {
                          const mode = e.target.value;
                          setInvoice((prev) => {
                            const draft = updateInvoiceLine(prev, index, { mode });
                            const line = draft.lines[index];
                            if (!line?.missingAwb && line?.zone) {
                              scheduleRateRecalculation(draft);
                            }
                            return draft;
                          });
                        }}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        className={cellInput}
                        value={numericInputValue(line.pcs ?? line.noOfBoxes)}
                        onChange={(e) => {
                          const pcs = parseOptionalNumber(e.target.value);
                          setInvoice((prev) =>
                            updateInvoiceLine(prev, index, {
                              pcs,
                              noOfBoxes: pcs,
                            })
                          );
                        }}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        className={cellInput}
                        value={numericInputValue(line.rovChg)}
                        title={
                          !rovEnabledForCompany
                            ? "ROV not enabled for this company in Rate Management"
                            : undefined
                        }
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateLineChargeField(prev, index, "rovChg", e.target.value)
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        value={numericInputValue(line.docChg ?? line.docketChg)}
                        readOnly={invoice.generationMethod === "excel"}
                        title={
                          invoice.generationMethod === "excel"
                            ? "DOC is calculated from Rate Management for Excel uploads"
                            : undefined
                        }
                        className={`${cellInput}${
                          invoice.generationMethod === "excel" ? " bg-slate-50 cursor-default" : ""
                        }`}
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateLineChargeField(prev, index, "docChg", e.target.value)
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        className={cellInput}
                        value={numericInputValue(line.odaChg)}
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateLineChargeField(prev, index, "odaChg", e.target.value)
                          )
                        }
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        className={cellInput}
                        value={numericInputValue(line.chargeableWeight)}
                        onChange={(e) => {
                          const weight = parseOptionalNumber(e.target.value);
                          setInvoice((prev) => {
                            const draft = updateInvoiceLine(prev, index, {
                              chargeableWeight: weight,
                            });
                            const line = draft.lines[index];
                            if (weight != null && !line?.missingAwb && line?.zone) {
                              scheduleRateRecalculation(draft);
                            }
                            return draft;
                          });
                        }}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        className={cellInput}
                        value={lineAmountInputValue(line)}
                        title="Order line total (freight + ROV + DOC + ODA)"
                        onChange={(e) =>
                          setInvoice((prev) =>
                            updateLineChargeField(prev, index, "lineTotal", e.target.value)
                          )
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {invoice.errors?.length > 0 && (
            <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4">
              <h3 className="text-sm font-bold text-amber-900 mb-2">Warnings</h3>
              <ul className="text-sm text-amber-800 space-y-1">
                {invoice.errors.map((err) => (
                  <li key={`${err.awb}-${err.message}`}>
                    <strong>{err.awb}</strong>: {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      </>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History size={18} className="text-indigo-600" />
            <h2 className="text-lg font-bold text-[#1B2B4B]">Saved Invoice History</h2>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
              Billing period month
            </label>
            <input
              type="month"
              className={inputClass}
              value={historyMonth}
              onChange={(e) => setHistoryMonth(e.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Filter by the invoice&apos;s billing period month (from Bill Period To, or From if To is
          empty). Saved PDF/Excel use the stored snapshot, not live order rates.
        </p>
        {historyLoading ? (
          <p className="text-sm text-slate-500">Loading history...</p>
        ) : historyRows.length === 0 ? (
          <p className="text-sm text-slate-500">No saved invoices for this billing period month.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left">
                <tr>
                  <th className="px-3 py-2 font-bold">Invoice No.</th>
                  <th className="px-3 py-2 font-bold">Company</th>
                  <th className="px-3 py-2 font-bold">Bill period</th>
                  <th className="px-3 py-2 font-bold">Invoice date</th>
                  <th className="px-3 py-2 font-bold">Lines</th>
                  <th className="px-3 py-2 font-bold">Bill Amount</th>
                  <th className="px-3 py-2 font-bold">Saved</th>
                  <th className="px-3 py-2 font-bold">Download</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((row) => (
                  <tr key={row._id} className="border-t border-slate-100">
                    <td className="px-3 py-2 font-medium">{row.invoiceNumber}</td>
                    <td className="px-3 py-2">
                      <div>{row.companyName || row.companyID}</div>
                      <div className="text-xs text-slate-500">{row.companyID}</div>
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {row.billPeriodFrom || row.billPeriodTo
                        ? `${row.billPeriodFrom || "—"} – ${row.billPeriodTo || "—"}`
                        : row.billingMonth || "—"}
                    </td>
                    <td className="px-3 py-2">
                      {row.invoiceDate
                        ? new Date(row.invoiceDate).toLocaleDateString("en-IN")
                        : "—"}
                    </td>
                    <td className="px-3 py-2">{row.lineCount}</td>
                    <td className="px-3 py-2 font-medium">{formatMoney(row.billAmount)}</td>
                    <td className="px-3 py-2 text-slate-500 text-xs">
                      {row.createdAt
                        ? new Date(row.createdAt).toLocaleString("en-IN")
                        : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleHistoryPdf(row._id)}
                          disabled={Boolean(historyExporting)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <FileText size={12} />
                          {historyExporting === `pdf-${row._id}` ? "..." : "PDF"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHistoryExcel(row._id)}
                          disabled={Boolean(historyExporting)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <FileSpreadsheet size={12} />
                          {historyExporting === `excel-${row._id}` ? "..." : "Excel"}
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => handleDeleteHistory(row)}
                            disabled={Boolean(historyExporting)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                            title="Delete saved invoice"
                          >
                            <Trash2 size={12} />
                            {historyExporting === `delete-${row._id}` ? "..." : "Delete"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default InvoiceGenerationPage;
