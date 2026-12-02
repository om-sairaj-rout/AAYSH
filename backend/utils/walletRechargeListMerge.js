const { buildMtxCode, buildMrcCode } = require("./walletTransactionCodes");

const round2 = (value) => Number(Number(value || 0).toFixed(2));

const normalizeOnlineRechargeRow = (row) => {
  const completedAt = row.completedAt || row.createdAt;
  return {
    _id: row._id,
    companyID: row.companyID,
    amount: round2(row.amount),
    status: row.status || "pending",
    createdAt: row.createdAt,
    completedAt,
    transactionCode: row.transactionCode || buildMrcCode(row._id),
    bankTransactionId: row.providerPaymentId || "",
    paymentMethod: "Online",
    paymentProvider: row.paymentProvider || "razorpay",
    reason: String(row.notes || "").trim(),
    sourceType: "online",
    sortAt: completedAt ? new Date(completedAt).getTime() : 0,
  };
};

const normalizeManualCreditRow = (row) => {
  const reason =
    String(row.meta?.adminReason || row.meta?.displayDescription || row.description || "").trim();
  return {
    _id: row._id,
    companyID: row.companyID,
    amount: round2(row.amount),
    status: "completed",
    createdAt: row.createdAt,
    completedAt: row.createdAt,
    transactionCode: row.meta?.transactionCode || buildMtxCode(row._id),
    bankTransactionId: "",
    paymentMethod: "Manual Credit",
    paymentProvider: "manual",
    reason,
    sourceType: "manual",
    sortAt: row.createdAt ? new Date(row.createdAt).getTime() : 0,
  };
};

const mergeRechargeListRows = (rechargeRows = [], manualCreditRows = []) => {
  const merged = [
    ...rechargeRows.map(normalizeOnlineRechargeRow),
    ...manualCreditRows.map(normalizeManualCreditRow),
  ];
  merged.sort((a, b) => b.sortAt - a.sortAt);
  return merged;
};

const paginateMergedRows = (rows, page, limit) => {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const total = rows.length;
  const skip = (safePage - 1) * safeLimit;
  return {
    rows: rows.slice(skip, skip + safeLimit),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.ceil(total / safeLimit) || 1,
    },
  };
};

module.exports = {
  normalizeOnlineRechargeRow,
  normalizeManualCreditRow,
  mergeRechargeListRows,
  paginateMergedRows,
};