const { RATE_ZONES } = require("../constants/rateZones");
const getCategory = require("./categoryMapper");
const { resolvePincodeRateZone } = require("./resolvePincodeRateZone");
const { normalizePincodeCell, INDIAN_PINCODE_REGEX } = require("./parsePincodeExcel");

const normalizeZoneLabel = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return null;
  return RATE_ZONES.find((z) => z.toLowerCase() === raw.toLowerCase()) || null;
};

const CITY_ALIASES = {
  bengaluru: "bangalore",
  bangalore: "bangalore",
  bombay: "mumbai",
  mumbai: "mumbai",
  chennai: "chennai",
  madras: "chennai",
  kolkata: "kolkata",
  calcutta: "kolkata",
};

const resolveZoneForExcelRow = async ({ zoneText, des, state, pincode }) => {
  const pinRaw = String(pincode || "").trim();
  if (pinRaw) {
    const normalizedPin = normalizePincodeCell(pinRaw);
    if (!normalizedPin || !INDIAN_PINCODE_REGEX.test(normalizedPin)) {
      return {
        error: `Invalid pincode "${pinRaw}". Enter a valid 6-digit Indian pincode.`,
      };
    }
    const resolved = await resolvePincodeRateZone({ pincode: normalizedPin });
    return {
      zone: resolved.zone,
      source: "pincode_zone_mapping",
      pincode: normalizedPin,
    };
  }

  const fromZoneCol = normalizeZoneLabel(zoneText);
  if (fromZoneCol) return { zone: fromZoneCol, source: "column" };

  if (zoneText) {
    return {
      error: `Invalid zone "${zoneText}". Use one of: ${RATE_ZONES.join(", ")}`,
    };
  }

  const desAsZone = normalizeZoneLabel(des);
  if (desAsZone) return { zone: desAsZone, source: "des_zone" };

  const city = String(des || "").trim();
  if (!city) {
    return {
      error:
        "Could not resolve rate zone. Add ZONE (rate zone), DES (city), or PINCODE.",
    };
  }

  const cityKey = city.toLowerCase();
  const mappedCity = CITY_ALIASES[cityKey] || city;
  const mappedState = cityKey === "gujarat" ? "gujarat" : state || "";
  return {
    zone: getCategory(mappedCity, mappedState),
    source: "categoryMapper",
  };
};

module.exports = {
  normalizeZoneLabel,
  resolveZoneForExcelRow,
};