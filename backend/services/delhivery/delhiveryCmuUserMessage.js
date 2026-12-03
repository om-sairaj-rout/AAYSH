const GENERIC_DELHIVERY_RMK =
  /internal error has occurred|client\.support@delhivery\.com/i;

const parseCmuPackages = (data) => {
  const list = data?.packages || data?.package_status;
  if (!Array.isArray(list)) return [];
  return list.map((row) => ({
    success: /success/i.test(String(row.status || row.Status || "")),
    raw: row,
  }));
};

const collectPackageRemarks = (data) => {
  const packages = parseCmuPackages(data);
  const parts = [];
  for (const pkg of packages) {
    const remarks = pkg.raw?.remarks;
    if (Array.isArray(remarks)) {
      parts.push(...remarks.map((r) => String(r).trim()).filter(Boolean));
    } else if (remarks) {
      parts.push(String(remarks).trim());
    } else if (pkg.status && !pkg.success) {
      const statusText = String(pkg.status).trim();
      if (statusText && !/^success$/i.test(statusText)) {
        parts.push(statusText);
      }
    }
  }
  return [...new Set(parts)];
};

/**
 * Prefer per-package remarks over Delhivery's generic top-level rmk.
 */
const resolveDelhiveryCmuUserMessage = (
  data,
  fallback = "Delhivery could not create this shipment."
) => {
  if (!data || typeof data !== "object") {
    return fallback;
  }

  const remarks = collectPackageRemarks(data);
  if (remarks.length) {
    return remarks.join(" ");
  }

  if (typeof data.error === "string" && data.error.trim()) {
    return data.error.trim();
  }
  if (typeof data.message === "string" && data.message.trim()) {
    return data.message.trim();
  }

  const rmk = String(data.rmk || "").trim();
  if (rmk && !GENERIC_DELHIVERY_RMK.test(rmk)) {
    return rmk;
  }

  if (GENERIC_DELHIVERY_RMK.test(rmk)) {
    return (
      "Delhivery rejected this shipment. Check the customer phone number, " +
      "address, and pincode, then try again."
    );
  }

  return fallback;
};

const isGenericDelhiveryRmk = (text) =>
  GENERIC_DELHIVERY_RMK.test(String(text || ""));

module.exports = {
  resolveDelhiveryCmuUserMessage,
  collectPackageRemarks,
  isGenericDelhiveryRmk,
};