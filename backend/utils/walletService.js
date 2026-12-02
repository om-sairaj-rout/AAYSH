const mongoose = require("mongoose");
const { buildMtxCode, buildMrcCode } = require("./walletTransactionCodes");
const { resolveWalletCreatedAtRange } = require("./walletTransactionDateFilter");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const WalletRecharge = require("../models/walletRecharge.model");
const Company = require("../models/company.model");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");

const ADMIN_ADJUSTMENT_REASONS = {
  manual_credit: "Manual wallet credit",
  payment_adjustment: "Payment adjustment",
  order_charge_correction: "Order charge correction",
  weight_correction: "Weight correction",
  oda_correction: "ODA charge correction",
  refund_adjustment: "Refund adjustment",
  penalty_charge: "Penalty or additional charge",
  other: "Other",
};

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const {
  runInWalletTransaction,
  sessionOption,
} = require("./walletMongoSession");

const round2 = (value) => Number(Number(value || 0).toFixed(2));

const mapDuplicateWalletResult = async ({
  error,
  referenceType,
  referenceId,
}) => {
  if (error?.code !== 11000) return null;
  if (referenceType && referenceId) {
    const existing = await WalletTransaction.findOne({
      referenceType,
      referenceId,
    }).lean();
    if (existing) {
      return {
        success: true,
        duplicate: true,
        transaction: existing,
        message: "Wallet transaction already recorded.",
      };
    }
  }
  return {
    success: false,
    message: "Duplicate wallet transaction detected.",
    duplicate: true,
  };
};

const normalizeCompanyID = (companyID) =>
  String(companyID || "").trim().toUpperCase();

const getOrCreateWallet = async (companyID) => {
  const normalized = normalizeCompanyID(companyID);
  if (!normalized) {
    throw new Error("Company ID is required.");
  }

  let wallet = await Wallet.findOne({ companyID: normalized });
  if (!wallet) {
    wallet = await Wallet.create({
      companyID: normalized,
      balance: 0,
      totalCredit: 0,
      totalDebit: 0,
    });
  }
  return wallet;
};

const getWalletSummary = async (companyID) => {
  const wallet = await getOrCreateWallet(companyID);
  return {
    companyID: wallet.companyID,
    balance: round2(wallet.balance),
    totalCredit: round2(wallet.totalCredit),
    totalDebit: round2(wallet.totalDebit),
    updatedAt: wallet.updatedAt,
  };
};

const isWalletEnabledForCompany = async (companyID) => {
  const normalized = normalizeCompanyID(companyID);
  if (!normalized) return false;
  const company = await Company.findOne({ companyID: normalized })
    .select("walletEnabled")
    .lean();
  return Boolean(company?.walletEnabled);
};

const formatInsufficientWalletMessage = ({ balance, required }) => {
  const available = round2(balance);
  const needed = round2(required);
  const shortfall = round2(Math.max(0, needed - available));
  return `Insufficient wallet balance. Available: ₹${available.toFixed(
    2
  )}. Required: ₹${needed.toFixed(2)}. Shortfall: ₹${shortfall.toFixed(
    2
  )}. Please recharge your wallet.`;
};

const assertWalletCanAfford = async (companyID, amount) => {
  const normalized = normalizeCompanyID(companyID);
  const value = round2(amount);
  const wallet = await getOrCreateWallet(normalized);
  const balance = round2(wallet.balance);
  if (balance < value) {
    const shortfall = round2(value - balance);
    return {
      ok: false,
      message: formatInsufficientWalletMessage({ balance, required: value }),
      balance,
      required: value,
      shortfall,
    };
  }
  return { ok: true, balance, required: value, shortfall: 0 };
};

const ensureWalletReadyForShipment = async (companyID, chargeAmount) => {
  const affordCheck = await assertWalletCanAfford(companyID, chargeAmount);
  if (!affordCheck.ok) return affordCheck;
  return { ok: true };
};

const applyWalletMutation = async ({
  companyID,
  type,
  amount,
  category,
  description = "",
  referenceType = "",
  referenceId = null,
  rechargeId = null,
  createdBy = null,
  meta = {},
  allowNegativeBalance = false,
}) => {
  const normalized = normalizeCompanyID(companyID);
  const value = round2(amount);
  if (value <= 0) {
    return { success: false, message: "Amount must be greater than zero." };
  }

  const runMutation = async (session) => {
    const opts = sessionOption(session);

    if (type === "debit") {
      const debitFilter = { companyID: normalized };
      if (!allowNegativeBalance) {
        debitFilter.balance = { $gte: value };
      }

      const wallet = await Wallet.findOneAndUpdate(
        debitFilter,
        {
          $inc: { balance: -value, totalDebit: value },
        },
        { new: true, ...opts }
      );
      if (!wallet) {
        return {
          success: false,
          message: "Insufficient wallet balance for this operation.",
        };
      }

      const txId = new mongoose.Types.ObjectId();
      const transactionCode = buildMtxCode(txId);
      const balanceAfter = round2(wallet.balance);
      const balanceBefore = round2(balanceAfter + value);

      const [transaction] = await WalletTransaction.create(
        [
          {
            _id: txId,
            companyID: normalized,
            type: "debit",
            amount: value,
            balanceAfter,
            category,
            description,
            referenceType,
            referenceId,
            rechargeId,
            createdBy,
            meta: { ...meta, transactionCode, balanceBefore },
          },
        ],
        opts
      );

      return { success: true, wallet, transaction };
    }

    const wallet = await Wallet.findOneAndUpdate(
      { companyID: normalized },
      {
        $inc: { balance: value, totalCredit: value },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true, ...opts }
    );

    const txId = new mongoose.Types.ObjectId();
    const transactionCode = buildMtxCode(txId);
    const balanceAfter = round2(wallet.balance);
    const balanceBefore = round2(balanceAfter - value);

    const [transaction] = await WalletTransaction.create(
      [
        {
          _id: txId,
          companyID: normalized,
          type: "credit",
          amount: value,
          balanceAfter,
          category,
          description,
          referenceType,
          referenceId,
          rechargeId,
          createdBy,
          meta: { ...meta, transactionCode, balanceBefore },
        },
      ],
      opts
    );

    return { success: true, wallet, transaction };
  };

  try {
    const { result } = await runInWalletTransaction(runMutation);
    return result;
  } catch (error) {
    const duplicateResult = await mapDuplicateWalletResult({
      error,
      referenceType,
      referenceId,
    });
    if (duplicateResult) return duplicateResult;
    throw error;
  }
};

const syncOrderWalletDebitFields = async ({
  order,
  chargeAmount,
  transaction,
}) => {
  if (!order?._id || !transaction?._id) return;
  const amount = round2(chargeAmount);
  const needsSync =
    !order.walletDeductedAt ||
    !order.walletTransactionId ||
    round2(order.walletChargeAmount || 0) !== amount;
  if (!needsSync) return;
  await Order.updateOne(
    { _id: order._id },
    {
      walletDeductedAt: order.walletDeductedAt || new Date(),
      walletChargeAmount: amount,
      walletTransactionId: transaction._id,
    }
  );
};

const debitForOrder = async ({
  companyID,
  orderId,
  amount,
  description,
  createdBy,
  meta = {},
}) => {
  const existing = await WalletTransaction.findOne({
    referenceType: "order",
    referenceId: orderId,
  }).lean();
  if (existing) {
    return {
      success: true,
      duplicate: true,
      transaction: existing,
      message: "Order wallet charge already recorded.",
    };
  }

  const mutationResult = await applyWalletMutation({
    companyID,
    type: "debit",
    amount,
    category: "order_charge",
    description: description || "Shipment charge",
    referenceType: "order",
    referenceId: orderId,
    createdBy,
    meta: {
      ...meta,
      displayDescription: meta.displayDescription || "Shipment Manifested",
    },
  });

  if (!mutationResult.success && mutationResult.duplicate) {
    const raced = await WalletTransaction.findOne({
      referenceType: "order",
      referenceId: orderId,
    }).lean();
    if (raced) {
      return {
        success: true,
        duplicate: true,
        transaction: raced,
        message: "Order wallet charge already recorded.",
      };
    }
  }

  return mutationResult;
};

const buildOrderChargeIdempotencyKey = (orderId, previousCharge, newCharge) =>
  `order_charge:${String(orderId)}:${round2(previousCharge)}:${round2(newCharge)}`;

const applyOrderChargeDelta = async ({
  companyID,
  orderId,
  previousCharge,
  newCharge,
  description,
  createdBy,
  meta = {},
}) => {
  const prev = round2(previousCharge);
  const next = round2(newCharge);
  const diff = round2(next - prev);

  if (diff === 0) {
    return { success: true, skipped: true, delta: 0 };
  }

  const idempotencyKey = buildOrderChargeIdempotencyKey(orderId, prev, next);
  const existing = await WalletTransaction.findOne({
    "meta.idempotencyKey": idempotencyKey,
  }).lean();
  if (existing) {
    return {
      success: true,
      duplicate: true,
      delta: diff,
      transaction: existing,
      message: "Charge adjustment already applied.",
    };
  }

  const sharedMeta = {
    ...meta,
    orderId: String(orderId),
    idempotencyKey,
    previousCharge: prev,
    newCharge: next,
    delta: diff,
    displayDescription:
      meta.displayDescription ||
      (diff > 0 ? "Shipment charge adjustment (debit)" : "Shipment charge adjustment (credit)"),
  };

  if (diff > 0) {
    return applyWalletMutation({
      companyID,
      type: "debit",
      amount: diff,
      category: "order_charge",
      description,
      referenceType: "order_charge_delta",
      referenceId: new mongoose.Types.ObjectId(),
      createdBy,
      allowNegativeBalance: true,
      meta: sharedMeta,
    });
  }

  return applyWalletMutation({
    companyID,
    type: "credit",
    amount: Math.abs(diff),
    category: "adjustment",
    description,
    referenceType: "order_charge_delta",
    referenceId: new mongoose.Types.ObjectId(),
    createdBy,
    meta: sharedMeta,
  });
};

const debitOrderChargeAdjustment = async (params) => applyOrderChargeDelta(params);

const refundOrderCancellation = async ({ order, createdBy = null }) => {
  if (!order?.walletDeductedAt) {
    return { success: true, skipped: true, reason: "No wallet charge on order." };
  }

  const original = round2(order.walletChargeAmount || 0);
  if (original <= 0) {
    return { success: true, skipped: true, reason: "Zero wallet charge." };
  }

  const existing = await WalletTransaction.findOne({
    referenceType: "order_cancel_refund",
    referenceId: order._id,
  }).lean();
  if (existing) {
    return {
      success: true,
      duplicate: true,
      transaction: existing,
      message: "Cancellation refund already processed.",
    };
  }

  const refundAmount = round2(original * 0.5);
  if (refundAmount <= 0) {
    return { success: true, skipped: true, reason: "Refund amount is zero." };
  }

  return applyWalletMutation({
    companyID: order.companyID,
    type: "credit",
    amount: refundAmount,
    category: "order_refund",
    description: `50% refund for cancelled AWB — order ${order.externalOrderId}`,
    referenceType: "order_cancel_refund",
    referenceId: order._id,
    createdBy,
    meta: {
      externalOrderId: order.externalOrderId,
      originalCharge: original,
      refundPercent: 50,
      displayDescription: "AWB cancellation refund (50%)",
    },
  });
};

const adminAdjustWallet = async ({
  companyID,
  amount,
  direction,
  note,
  reasonKey,
  customReason,
  shipmentDetails = {},
  createdBy,
}) => {
  const value = round2(amount);
  if (value <= 0) {
    return { success: false, message: "Amount must be greater than zero." };
  }

  const key = String(reasonKey || "").trim();
  let reasonLabel = ADMIN_ADJUSTMENT_REASONS[key] || String(note || "").trim();

  if (key === "other") {
    const custom = String(customReason || note || "").trim();
    if (!custom) {
      return {
        success: false,
        message: "A custom reason is required when Other is selected.",
      };
    }
    reasonLabel = custom;
  }

  if (!reasonLabel) {
    return { success: false, message: "A reason is required for wallet adjustments." };
  }

  const optionalDetails = {
    externalOrderId: String(shipmentDetails.externalOrderId || "").trim(),
    awbNumber: String(shipmentDetails.awbNumber || "").trim(),
    weight: shipmentDetails.weight !== undefined && shipmentDetails.weight !== ""
      ? round2(shipmentDetails.weight)
      : null,
    zone: String(shipmentDetails.zone || "").trim(),
    serviceMode: String(shipmentDetails.serviceMode || "").trim(),
    chargeableWeight:
      shipmentDetails.chargeableWeight !== undefined &&
      shipmentDetails.chargeableWeight !== ""
        ? round2(shipmentDetails.chargeableWeight)
        : null,
    odaCharge:
      shipmentDetails.odaCharge !== undefined && shipmentDetails.odaCharge !== ""
        ? round2(shipmentDetails.odaCharge)
        : null,
  };

  const isCredit = direction === "credit";
  return applyWalletMutation({
    companyID,
    type: isCredit ? "credit" : "debit",
    amount: value,
    category: isCredit ? "admin_credit" : "admin_debit",
    description: reasonLabel,
    createdBy,
    meta: {
      adminReason: reasonLabel,
      adminReasonKey: key || "legacy",
      adminCustomReason: key === "other" ? reasonLabel : "",
      displayDescription: reasonLabel,
      ...optionalDetails,
      shipmentDetails: optionalDetails,
    },
  });
};

const logOrderWalletFieldChange = async ({
  companyID,
  orderId,
  description,
  meta = {},
  createdBy = null,
}) => {
  const normalized = normalizeCompanyID(companyID);
  const wallet = await getOrCreateWallet(normalized);
  const txId = new mongoose.Types.ObjectId();
  const transactionCode = buildMtxCode(txId);

  const transaction = await WalletTransaction.create({
    _id: txId,
    companyID: normalized,
    type: "debit",
    amount: 0,
    balanceAfter: round2(wallet.balance),
    category: "adjustment",
    description,
    referenceType: "order_field_change",
    referenceId: new mongoose.Types.ObjectId(),
    createdBy,
    meta: {
      ...meta,
      orderId: String(orderId),
      transactionCode,
      noBalanceChange: true,
      displayDescription: description,
    },
  });

  return { success: true, transaction };
};

const buildTransactionListFilter = ({
  companyID,
  type,
  category,
  fromDate,
  toDate,
  awb,
  search,
}) => {
  const normalized = normalizeCompanyID(companyID);
  const filter = { companyID: normalized };

  if (type === "credit" || type === "debit") {
    filter.type = type;
  }
  if (category && category !== "recharge" && category !== "admin_credit") {
    filter.category = category;
  } else {
    filter.category = { $nin: ["recharge", "admin_credit"] };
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

  return filter;
};

const enrichTransactionRows = async (rows, companyName = "") => {
  const orderIds = [
    ...new Set(
      rows
        .map((row) => {
          if (row.referenceType === "order" || row.referenceType === "order_cancel_refund") {
            return row.referenceId;
          }
          if (
            (row.referenceType === "order_adjustment" ||
              row.referenceType === "order_field_change" ||
              row.referenceType === "order_charge_delta") &&
            row.meta?.orderId
          ) {
            return row.meta.orderId;
          }
          if (row.meta?.orderId) return row.meta.orderId;
          return null;
        })
        .filter(Boolean)
        .map((id) => String(id))
    ),
  ];

  const orders = orderIds.length
    ? await Order.find({ _id: { $in: orderIds } })
        .select("externalOrderId category companyID")
        .lean()
    : [];
  const orderMap = new Map(orders.map((o) => [String(o._id), o]));

  const originalDebits = orderIds.length
    ? await WalletTransaction.find({
        referenceType: "order",
        referenceId: { $in: orderIds },
      })
        .select("_id referenceId meta amount")
        .lean()
    : [];
  const originalDebitByOrderId = new Map(
    originalDebits.map((tx) => [String(tx.referenceId), tx.meta])
  );

  const shippings = orderIds.length
    ? await Shipping.find({ orderId: { $in: orderIds } })
        .select("orderId awbNumber serviceType")
        .lean()
    : [];
  const shippingMap = new Map(shippings.map((s) => [String(s.orderId), s]));

  return rows.map((row) => {
    const orderId =
      row.referenceType === "order" || row.referenceType === "order_cancel_refund"
        ? String(row.referenceId || "")
        : String(row.meta?.orderId || row.referenceId || "");
    const order = orderMap.get(orderId);
    const shipping = shippingMap.get(orderId);
    const displayWeightKg = resolveTransactionDisplayWeightKg(row);
    const weightLabel = weightKgToGramLabel(displayWeightKg);
    const zone = row.meta?.zone || order?.category || "—";
    const displayDescription =
      row.meta?.displayDescription ||
      row.meta?.adminReason ||
      row.description ||
      row.category;

    const balanceAfter = round2(row.balanceAfter);
    const amount = round2(row.amount);
    const balanceBefore =
      row.meta?.balanceBefore != null
        ? round2(row.meta.balanceBefore)
        : row.type === "debit"
          ? round2(balanceAfter + amount)
          : round2(balanceAfter - amount);

    const beforeSnapshot = row.meta?.beforeSnapshot || null;
    const afterSnapshot = row.meta?.afterSnapshot || null;
  const weightMismatch = buildWeightMismatchView(row, {
    originalDebitMeta: originalDebitByOrderId.get(orderId),
  });

    return {
      ...row,
      balanceBefore,
      transactionCode:
        row.meta?.transactionCode || buildMtxCode(row._id),
      fieldChanges: row.meta?.fieldChanges || [],
      mismatchDetails: row.meta?.mismatchDetails || row.meta?.fieldChanges || [],
      beforeSnapshot,
      afterSnapshot,
      weightMismatch,
      companyName: companyName || row.meta?.companyName || "",
      externalOrderId:
        order?.externalOrderId ||
        row.meta?.externalOrderId ||
        row.meta?.shipmentDetails?.externalOrderId ||
        "",
      awbNumber:
        String(shipping?.awbNumber || "").trim() ||
        String(row.meta?.awbNumber || "").trim() ||
        String(row.meta?.shipmentDetails?.awbNumber || "").trim() ||
        "",
      weightLabel,
      zoneLabel: zone,
      displayDescription,
    };
  });
};

const listTransactions = async ({
  companyID,
  page = 1,
  limit = 20,
  type,
  category,
  fromDate,
  toDate,
  awb,
  search,
}) => {
  const normalized = normalizeCompanyID(companyID);
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const skip = (safePage - 1) * safeLimit;

  const filter = buildTransactionListFilter({
    companyID: normalized,
    type,
    category,
    fromDate,
    toDate,
    awb,
    search,
  });

  const company = await Company.findOne({ companyID: normalized })
    .select("companyName")
    .lean();

  const [rows, total] = await Promise.all([
    WalletTransaction.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    WalletTransaction.countDocuments(filter),
  ]);

  const enriched = await enrichTransactionRows(rows, company?.companyName || "");

  return {
    rows: enriched,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.ceil(total / safeLimit) || 1,
    },
  };
};

const {
  mergeRechargeListRows,
  paginateMergedRows,
} = require("./walletRechargeListMerge");
const {
  resolveTransactionDisplayWeightKg,
  buildWeightMismatchView,
  weightKgToGramLabel,
} = require("./walletTransactionWeightDisplay");

const buildManualCreditRechargeFilter = ({
  companyID,
  fromDate,
  toDate,
  search,
}) => {
  const filter = {
    companyID,
    type: "credit",
    category: "admin_credit",
  };
  const createdAtRange = resolveWalletCreatedAtRange(fromDate, toDate);
  if (createdAtRange) {
    filter.createdAt = createdAtRange;
  }
  const searchTerm = String(search || "").trim();
  if (searchTerm) {
    const escaped = escapeRegex(searchTerm);
    const orClauses = [
      { description: { $regex: escaped, $options: "i" } },
      { "meta.adminReason": { $regex: escaped, $options: "i" } },
      { "meta.transactionCode": { $regex: escaped, $options: "i" } },
    ];
    if (mongoose.Types.ObjectId.isValid(searchTerm)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(searchTerm) });
    }
    filter.$or = orClauses;
  }
  return filter;
};

const listRecharges = async ({
  companyID,
  page = 1,
  limit = 20,
  fromDate,
  toDate,
  search,
}) => {
  const normalized = normalizeCompanyID(companyID);

  const rechargeFilter = { companyID: normalized };
  const createdAtRange = resolveWalletCreatedAtRange(fromDate, toDate);
  if (createdAtRange) {
    rechargeFilter.createdAt = createdAtRange;
  }
  const searchTerm = String(search || "").trim();
  if (searchTerm) {
    const escaped = escapeRegex(searchTerm);
    const orClauses = [
      { transactionCode: { $regex: escaped, $options: "i" } },
      { providerPaymentId: { $regex: escaped, $options: "i" } },
      { notes: { $regex: escaped, $options: "i" } },
    ];
    if (mongoose.Types.ObjectId.isValid(searchTerm)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(searchTerm) });
    }
    rechargeFilter.$or = orClauses;
  }

  const manualFilter = buildManualCreditRechargeFilter({
    companyID: normalized,
    fromDate,
    toDate,
    search,
  });

  const [rechargeRows, manualCreditRows] = await Promise.all([
    WalletRecharge.find(rechargeFilter).sort({ createdAt: -1 }).lean(),
    WalletTransaction.find(manualFilter).sort({ createdAt: -1 }).lean(),
  ]);

  const merged = mergeRechargeListRows(rechargeRows, manualCreditRows);
  const publicRows = merged.map(({ sortAt, sourceType, ...rest }) => ({
    ...rest,
    sourceType,
  }));

  return paginateMergedRows(publicRows, page, limit);
};

module.exports = {
  round2,
  formatInsufficientWalletMessage,
  normalizeCompanyID,
  getOrCreateWallet,
  getWalletSummary,
  isWalletEnabledForCompany,
  assertWalletCanAfford,
  ensureWalletReadyForShipment,
  applyWalletMutation,
  applyOrderChargeDelta,
  debitForOrder,
  debitOrderChargeAdjustment,
  logOrderWalletFieldChange,
  refundOrderCancellation,
  adminAdjustWallet,
  ADMIN_ADJUSTMENT_REASONS,
  listTransactions,
  listRecharges,
  syncOrderWalletDebitFields,
};
