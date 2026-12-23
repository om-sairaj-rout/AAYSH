const {
  getRazorpayXCredentials,
  isRazorpayXConfigured,
  isRazorpayXEnabled,
  isRazorpayXLive,
} = require("../../config/razorpayXConfig");
const { razorpayXRequest } = require("./razorpayXHttp");

const DEFAULT_CACHE_MS = Number(process.env.RAZORPAYX_BALANCE_CACHE_MS) || 30_000;

/** @type {Map<string, { expiresAt: number, payload: object }>} */
const cacheByKey = new Map();

const paiseToRupees = (paise) => {
  const n = Number(paise);
  if (!Number.isFinite(n)) return null;
  return Math.round(n) / 100;
};

const balanceCacheKey = () => {
  const { accountNumber, keyId } = getRazorpayXCredentials();
  const mode = isRazorpayXLive() ? "live" : "test";
  return `${mode}:${keyId}:${accountNumber}`;
};

const pickBalanceItem = (items, accountNumber) => {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return null;
  const needle = String(accountNumber || "").trim();
  if (!needle) {
    const err = new Error("RAZORPAYX_ACCOUNT_NUMBER is not configured.");
    err.code = "RAZORPAYX_BALANCE_ACCOUNT_MISSING";
    throw err;
  }
  const match = list.find((row) => String(row.account_number || "").trim() === needle);
  if (!match) {
    const err = new Error(
      `No balance item matched configured payout account ${needle.slice(-4).padStart(needle.length, "*")}. Check RAZORPAYX_ACCOUNT_NUMBER for the current mode.`
    );
    err.code = "RAZORPAYX_BALANCE_ACCOUNT_MISMATCH";
    throw err;
  }
  return match;
};

const fetchRazorpayXBalanceFromApi = async () => {
  if (!isRazorpayXEnabled()) {
    const err = new Error("RazorpayX is disabled.");
    err.code = "RAZORPAYX_DISABLED";
    throw err;
  }
  if (!isRazorpayXConfigured()) {
    const err = new Error("RazorpayX credentials are not configured.");
    err.code = "RAZORPAYX_NOT_CONFIGURED";
    throw err;
  }

  const { accountNumber } = getRazorpayXCredentials();
  const res = await razorpayXRequest({
    method: "GET",
    path: "/banking_balances",
  });

  if (!res.ok) {
    const msg =
      res.data?.error?.description ||
      res.error ||
      "Unable to fetch RazorpayX balance.";
    const err = new Error(msg);
    err.code = res.status === 429 ? "RAZORPAYX_RATE_LIMIT" : "RAZORPAYX_BALANCE_FAILED";
    err.status = res.status;
    throw err;
  }

  const row = pickBalanceItem(res.data?.items, accountNumber);

  const availablePaise =
    row.available_amount != null ? row.available_amount : row.amount != null ? row.amount : null;
  const availableAmountInr = paiseToRupees(availablePaise);
  if (availableAmountInr == null) {
    const err = new Error("RazorpayX balance response did not include a usable amount.");
    err.code = "RAZORPAYX_BALANCE_EMPTY";
    throw err;
  }

  return {
    availableAmountInr,
    currency: row.currency || "INR",
    testMode: !isRazorpayXLive(),
    accountMode: isRazorpayXLive() ? "live" : "test",
    fetchedAt: new Date().toISOString(),
    providerRefreshedAt: row.refreshed_at ? new Date(row.refreshed_at * 1000).toISOString() : null,
    accountNumberMasked: row.account_number
      ? `****${String(row.account_number).slice(-4)}`
      : "",
  };
};

const getRazorpayXBalance = async ({ refresh = false } = {}) => {
  const cacheKey = balanceCacheKey();
  const now = Date.now();
  const cached = cacheByKey.get(cacheKey);
  if (!refresh && cached && cached.expiresAt > now) {
    return { ...cached.payload, cached: true };
  }

  const payload = await fetchRazorpayXBalanceFromApi();
  const entry = {
    expiresAt: now + DEFAULT_CACHE_MS,
    payload: { ...payload, cached: false },
  };
  cacheByKey.set(cacheKey, entry);
  return entry.payload;
};

const clearRazorpayXBalanceCache = () => {
  cacheByKey.clear();
};

const assertSufficientRazorpayXBalance = async (totalPayableInr, { refresh = true } = {}) => {
  const balance = await getRazorpayXBalance({ refresh });
  const required = Number(totalPayableInr || 0);
  if (balance.availableAmountInr < required) {
    const err = new Error(
      `Insufficient RazorpayX balance. Available ${balance.availableAmountInr.toFixed(
        2
      )} INR, payout principal ${required.toFixed(2)} INR.`
    );
    err.code = "INSUFFICIENT_RAZORPAYX_BALANCE";
    err.balance = balance;
    throw err;
  }
  return balance;
};

module.exports = {
  paiseToRupees,
  getRazorpayXBalance,
  clearRazorpayXBalanceCache,
  assertSufficientRazorpayXBalance,
  fetchRazorpayXBalanceFromApi,
  pickBalanceItem,
  balanceCacheKey,
};