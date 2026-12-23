const WAYBILL_CONSUMPTION_RE = /unable to consume waybill/i;

const packageWaybill = (row) =>
  String(row?.waybill || row?.wbn || row?.Waybill || row?.barcode || "").trim();

const packageRemarksText = (row) => {
  if (!row) return "";
  if (Array.isArray(row.remarks)) {
    return row.remarks.map((r) => String(r || "").trim()).filter(Boolean).join(" ");
  }
  return String(row.remarks || row.remark || "").trim();
};

/**
 * Delhivery CMU explicit waybill consumption failures (package-level).
 * Does not match wallet, phone, pincode, or generic internal errors.
 */
const detectWaybillConsumptionRejections = (apiResult) => {
  if (!apiResult) return [];

  const raw = apiResult.raw ?? apiResult;
  const packages = raw?.packages;
  if (!Array.isArray(packages) || !packages.length) {
    return [];
  }

  const results = [];
  for (const row of packages) {
    const waybill = packageWaybill(row);
    if (!waybill) continue;

    const remarks = packageRemarksText(row);
    const status = String(row.status || row.Status || "").trim();
    const combined = `${remarks} ${status}`;
    if (!WAYBILL_CONSUMPTION_RE.test(combined)) {
      continue;
    }

    const reason =
      remarks ||
      `Unable to consume waybill ${waybill} (Delhivery CMU rejection)`;
    results.push({ waybill, reason: reason.slice(0, 1000) });
  }

  return results;
};

const isWaybillConsumptionRejectionFor = (apiResult, awbNumber) => {
  const target = String(awbNumber || "").trim();
  if (!target) return false;
  return detectWaybillConsumptionRejections(apiResult).some(
    (r) => r.waybill === target
  );
};

module.exports = {
  WAYBILL_CONSUMPTION_RE,
  detectWaybillConsumptionRejections,
  isWaybillConsumptionRejectionFor,
};