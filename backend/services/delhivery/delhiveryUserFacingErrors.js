const { extractPackageResults } = require("./delhiveryCreateShipmentApi");
const {
  resolveDelhiveryCmuUserMessage,
  isGenericDelhiveryRmk,
} = require("./delhiveryCmuUserMessage");

const isDefiniteCmuFailure = (manifest) => {
  const data = manifest?.delhiveryResponse;
  if (!data) return false;

  const packages = extractPackageResults(data);
  if (packages.length > 0 && packages.every((p) => !p.success)) {
    return true;
  }

  if (data.success === false && packages.length > 0) {
    return true;
  }

  return false;
};

const extractDelhiveryRemarks = (manifest) => {
  const data = manifest?.delhiveryResponse;
  if (!data) return "";
  return resolveDelhiveryCmuUserMessage(data, "");
};

/**
 * Plain-language error for UI / API responses (no internal reconciliation jargon).
 */
const formatDelhiveryUserError = (manifest, fallback = "Delhivery could not create this shipment.") => {
  const fromResponse = extractDelhiveryRemarks(manifest);
  if (fromResponse) return fromResponse;

  const last = String(manifest?.lastError || "").trim();
  if (
    last &&
    !isGenericDelhiveryRmk(last) &&
    !/reconciliation|reserved AWB|manual verification/i.test(last)
  ) {
    return last;
  }

  if (isGenericDelhiveryRmk(last)) {
    return resolveDelhiveryCmuUserMessage(manifest?.delhiveryResponse, fallback);
  }

  return fallback;
};

module.exports = {
  isDefiniteCmuFailure,
  extractDelhiveryRemarks,
  formatDelhiveryUserError,
};