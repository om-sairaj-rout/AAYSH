const DEFAULT_COD_CHARGE = 70;

const round2 = (value) => Number(Number(value || 0).toFixed(2));

const parseCodChargeValue = (raw) => {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return round2(num);
};

/**
 * Flat COD fee for rate/shipping (not invoice COD collection).
 * Missing/null profile field → ₹70; explicit 0 stays 0.
 */
const resolveCodChargeForProfile = (profile) => {
  if (!profile) {
    return DEFAULT_COD_CHARGE;
  }
  if (profile.codCharge === null || profile.codCharge === undefined) {
    return DEFAULT_COD_CHARGE;
  }
  const num = Number(profile.codCharge);
  if (!Number.isFinite(num) || num < 0) {
    return DEFAULT_COD_CHARGE;
  }
  return round2(num);
};

const resolveCodChargeDisplay = (doc) => {
  if (!doc) {
    return DEFAULT_COD_CHARGE;
  }
  if (doc.codCharge === null || doc.codCharge === undefined) {
    return DEFAULT_COD_CHARGE;
  }
  const num = Number(doc.codCharge);
  if (!Number.isFinite(num) || num < 0) {
    return DEFAULT_COD_CHARGE;
  }
  return round2(num);
};

module.exports = {
  DEFAULT_COD_CHARGE,
  parseCodChargeValue,
  resolveCodChargeForProfile,
  resolveCodChargeDisplay,
};