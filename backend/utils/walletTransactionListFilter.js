const mongoose = require("mongoose");
const { resolveWalletCreatedAtRange } = require("./walletTransactionDateFilter");
const { RATE_ZONES } = require("../constants/rateZones");
const { buildWeightRangeFilterClause } = require("./walletTransactionWeightRange");

const normalizeCompanyID = (companyID) =>
  String(companyID || "")
    .trim()
    .toUpperCase();

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const defaultCategoryClause = { $nin: ["recharge", "admin_credit"] };

const WALLET_ZONE_FILTER_OPTIONS = [...RATE_ZONES];

const buildZoneFilterClause = (zoneLabel) => {
  const zone = String(zoneLabel || "").trim();
  if (!zone) return null;
  return { "meta.zone": zone };
};

const buildTransactionListFilter = ({
  companyID,
  type,
  category,
  fromDate,
  toDate,
  awb,
  search,
  weightRange,
  weightMinKg,
  weightMaxKg,
  zoneLabel,
}) => {
  const normalized = normalizeCompanyID(companyID);
  const filter = { companyID: normalized };

  if (type === "credit" || type === "debit") {
    filter.type = type;
  }
  if (category && category !== "recharge" && category !== "admin_credit") {
    filter.category = category;
  } else {
    filter.category = defaultCategoryClause;
  }
  const createdAtRange = resolveWalletCreatedAtRange(fromDate, toDate);
  if (createdAtRange) {
    filter.createdAt = createdAtRange;
  }
  const searchTerm = String(search || awb || "").trim();
  if (searchTerm) {
    const escaped = escapeRegex(searchTerm);
    const orClauses = [
      { "meta.awbNumber": { $regex: escaped, $options: "i" } },
      { "meta.externalOrderId": { $regex: escaped, $options: "i" } },
      { "meta.transactionCode": { $regex: escaped, $options: "i" } },
      { description: { $regex: escaped, $options: "i" } },
    ];
    if (mongoose.Types.ObjectId.isValid(searchTerm)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(searchTerm) });
    }
    filter.$or = orClauses;
  }

  const extra = [];
  const weightClause = buildWeightRangeFilterClause({
    weightRange,
    weightMinKg,
    weightMaxKg,
  });
  if (weightClause) extra.push(weightClause);

  const zoneClause = buildZoneFilterClause(zoneLabel);
  if (zoneClause) extra.push(zoneClause);

  if (extra.length) {
    filter.$and = [...(filter.$and || []), ...extra];
  }

  return filter;
};

const listTransactionFilterOptions = async () => ({
  weightRanges: [
    { id: "", label: "All Weights" },
    { id: "below1", label: "Below 1 kg" },
    { id: "1to3", label: "1–3 kg" },
    { id: "3to5", label: "3–5 kg" },
    { id: "5to10", label: "5–10 kg" },
    { id: "above10", label: "Above 10 kg" },
    { id: "custom", label: "Custom Range" },
  ],
  zones: WALLET_ZONE_FILTER_OPTIONS.map((zone) => ({ id: zone, label: zone })),
});

module.exports = {
  buildTransactionListFilter,
  listTransactionFilterOptions,
  defaultCategoryClause,
  WALLET_ZONE_FILTER_OPTIONS,
};