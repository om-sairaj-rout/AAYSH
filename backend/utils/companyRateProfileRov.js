const round2 = (value) => Number(Number(value || 0).toFixed(2));

/** Effective ROV % for companies that only have legacy `rovIncluded: true`. */
const LEGACY_DEFAULT_ROV_PERCENT = 0.3;

const parseRovPercentValue = (value) => {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return null;
  }
  return num;
};

const resolveRovPercent = (profile = {}) => {
  if (profile.rovPercent !== undefined && profile.rovPercent !== null) {
    const stored = parseRovPercentValue(profile.rovPercent);
    if (stored !== null) {
      return stored;
    }
  }
  if (Boolean(profile.rovIncluded)) {
    return LEGACY_DEFAULT_ROV_PERCENT;
  }
  return 0;
};

const isRovEnabledForProfile = (profile) => resolveRovPercent(profile) > 0;

const computeRovCharge = (invoiceValue, profile) => {
  const percent = resolveRovPercent(profile);
  if (percent <= 0) {
    return { rovPercent: 0, rovCharge: 0, rovIncluded: false };
  }
  const invoiceAmount = round2(invoiceValue);
  return {
    rovPercent: percent,
    rovCharge: round2((invoiceAmount * percent) / 100),
    rovIncluded: true,
  };
};

module.exports = {
  LEGACY_DEFAULT_ROV_PERCENT,
  parseRovPercentValue,
  resolveRovPercent,
  isRovEnabledForProfile,
  computeRovCharge,
};