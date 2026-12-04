const WEIGHT_RANGE_PRESETS = {
  below1: { minKg: 0, maxKg: 1, maxInclusive: false },
  "1to3": { minKg: 1, maxKg: 3, maxInclusive: true },
  "3to5": { minKg: 3, maxKg: 5, maxInclusive: true },
  "5to10": { minKg: 5, maxKg: 10, maxInclusive: true },
  above10: { minKg: 10, maxKg: null, maxInclusive: false },
};

const WEIGHT_KG_FIELDS = [
  "meta.weightSnapshot.chargeableWeightKg",
  "meta.chargeableWeight",
  "meta.newChargeableWeight",
];

const buildFieldRangeClause = (field, minKg, maxKg, maxInclusive) => {
  const range = {};
  if (minKg != null && Number.isFinite(minKg)) {
    range.$gte = minKg;
  }
  if (maxKg != null && Number.isFinite(maxKg)) {
    range[maxInclusive ? "$lte" : "$lt"] = maxKg;
  }
  if (!Object.keys(range).length) return null;
  return { [field]: range };
};

const buildWeightRangeFilterClause = ({
  weightRange,
  weightMinKg,
  weightMaxKg,
}) => {
  const rangeKey = String(weightRange || "").trim();
  let minKg = null;
  let maxKg = null;
  let maxInclusive = true;

  if (rangeKey === "custom") {
    minKg =
      weightMinKg !== undefined && weightMinKg !== ""
        ? Number(weightMinKg)
        : null;
    maxKg =
      weightMaxKg !== undefined && weightMaxKg !== ""
        ? Number(weightMaxKg)
        : null;
    if (minKg != null && !Number.isFinite(minKg)) return null;
    if (maxKg != null && !Number.isFinite(maxKg)) return null;
    if (minKg != null && maxKg != null && minKg > maxKg) return null;
    maxInclusive = true;
  } else if (rangeKey && WEIGHT_RANGE_PRESETS[rangeKey]) {
    const preset = WEIGHT_RANGE_PRESETS[rangeKey];
    minKg = preset.minKg;
    maxKg = preset.maxKg;
    maxInclusive = preset.maxInclusive;
  } else {
    return null;
  }

  const fieldClauses = WEIGHT_KG_FIELDS.map((field) =>
    buildFieldRangeClause(field, minKg, maxKg, maxInclusive)
  ).filter(Boolean);

  if (!fieldClauses.length) return null;
  return { $or: fieldClauses };
};

module.exports = {
  WEIGHT_RANGE_PRESETS,
  buildWeightRangeFilterClause,
};