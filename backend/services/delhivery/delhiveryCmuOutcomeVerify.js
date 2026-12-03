const { fetchDelhiveryPackagesTrackBulk } = require("./delhiveryPackageTrackApi");

const indexTrackingByWaybill = (raw) => {
  const map = new Map();
  if (!raw?.ShipmentData) return map;

  const rows = Array.isArray(raw.ShipmentData)
    ? raw.ShipmentData
    : [raw.ShipmentData];

  for (const row of rows) {
    const shipment = row?.Shipment || row;
    const awb = String(
      shipment?.AWB ||
        shipment?.awb ||
        shipment?.Waybill ||
        shipment?.waybill ||
        ""
    ).trim();
    if (!awb) continue;
    map.set(awb, true);
  }
  return map;
};

/**
 * After timeout/ambiguous CMU, check Delhivery tracking before reusing AWBs.
 */
const verifyDelhiveryWaybillsExist = async (waybills = []) => {
  const list = [...new Set(waybills.map((w) => String(w || "").trim()).filter(Boolean))];
  if (!list.length) {
    return { ok: true, exists: new Map(), noneExist: true, uncertain: false };
  }

  const track = await fetchDelhiveryPackagesTrackBulk(list);

  if (track?.error_code === "EMPTY_RESPONSE" || !track?.ok) {
    if (track?.uncertain) {
      return {
        ok: false,
        uncertain: true,
        message:
          track?.message ||
          "Could not verify Delhivery shipment status. Try again shortly.",
      };
    }
    if (track?.error_code === "EMPTY_RESPONSE") {
      return {
        ok: true,
        exists: new Map(list.map((wb) => [wb, false])),
        allExist: false,
        noneExist: true,
        uncertain: false,
      };
    }
    return {
      ok: false,
      uncertain: true,
      message:
        track?.message ||
        "Could not verify Delhivery shipment status. Try again shortly.",
    };
  }

  const payload = track?.raw || track?.data || track;
  const index = indexTrackingByWaybill(payload);
  const exists = new Map();
  for (const wb of list) {
    exists.set(wb, index.has(wb));
  }
  const allExist = list.every((wb) => exists.get(wb));
  const noneExist = list.every((wb) => !exists.get(wb));

  return { ok: true, exists, allExist, noneExist, uncertain: false };
};

module.exports = {
  verifyDelhiveryWaybillsExist,
};