/**
 * Read-only post-reset verification for Fiberise Fit (or --company).
 *   node scripts/fiberisePostResetVerify.js --company AAYSH-000003
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");

const BOOKED_PLUS = new Set([
  "Booked",
  "Shipped",
  "In Transit",
  "Out For Delivery",
  "Delivered",
  "RTO",
  "Returned",
  "Cancelled",
]);

const parseArgs = () => {
  const args = process.argv.slice(2);
  const idx = args.indexOf("--company");
  const companyID =
    idx >= 0 && args[idx + 1]
      ? String(args[idx + 1]).trim().toUpperCase()
      : "AAYSH-000003";
  return { companyID };
};

const run = async () => {
  const { companyID } = parseArgs();
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI required");
  await mongoose.connect(mongoUri);

  const orderIds = await Order.find({ companyID }).distinct("_id");
  const [wallet, txCount, orders, shippings, txs] = await Promise.all([
    Wallet.findOne({ companyID }).lean(),
    WalletTransaction.countDocuments({ companyID }),
    Order.find({ companyID })
      .select(
        "_id externalOrderId walletDeductedAt walletChargeAmount walletTransactionId paymentMethod createdAt"
      )
      .lean(),
    Shipping.find({ orderId: { $in: orderIds } })
      .select("orderId awbNumber shippingStatus")
      .lean(),
    WalletTransaction.find({ companyID, referenceType: "order" }).lean(),
  ]);

  const shippingByOrder = new Map(
    shippings.map((s) => [String(s.orderId), s])
  );

  const awbNoWalletFields = [];
  const pendingNeverManifested = [];
  const staleWalletFields = [];
  const manifestedNoAwb = [];

  for (const order of orders) {
    const sh = shippingByOrder.get(String(order._id));
    const awb = String(sh?.awbNumber || "").trim();
    const status = sh?.shippingStatus || "Pending";

    if (awb && !order.walletDeductedAt) {
      awbNoWalletFields.push({
        externalOrderId: order.externalOrderId,
        awb,
        shippingStatus: status,
      });
    }

    if (
      (order.walletDeductedAt || order.walletTransactionId) &&
      (!awb || status === "Pending")
    ) {
      staleWalletFields.push({
        externalOrderId: order.externalOrderId,
        walletDeductedAt: order.walletDeductedAt,
        walletTransactionId: order.walletTransactionId,
        awb: awb || null,
        shippingStatus: status,
      });
    }

    if (!awb && status === "Pending") {
      pendingNeverManifested.push(order.externalOrderId);
    }

    if (awb) continue;
    if (BOOKED_PLUS.has(status) && status !== "Pending") {
      manifestedNoAwb.push({
        externalOrderId: order.externalOrderId,
        shippingStatus: status,
      });
    }
  }

  const txByOrder = new Map();
  for (const tx of txs) {
    const key = String(tx.referenceId);
    if (!txByOrder.has(key)) txByOrder.set(key, []);
    txByOrder.get(key).push(tx);
  }
  const duplicateOrderDebits = [...txByOrder.entries()]
    .filter(([, rows]) => rows.length > 1)
    .map(([orderId, rows]) => ({ orderId, count: rows.length }));

  const missingTxnForWalletFlag = [];
  for (const order of orders) {
    if (!order.walletTransactionId) continue;
    const tx = await WalletTransaction.findById(order.walletTransactionId).lean();
    if (!tx) {
      missingTxnForWalletFlag.push({
        externalOrderId: order.externalOrderId,
        walletTransactionId: String(order.walletTransactionId),
      });
    }
  }

  const issues = [];
  if (duplicateOrderDebits.length) {
    issues.push({
      kind: "duplicate_order_debits_in_ledger",
      count: duplicateOrderDebits.length,
      sample: duplicateOrderDebits.slice(0, 5),
    });
  }
  if (missingTxnForWalletFlag.length) {
    issues.push({
      kind: "order_wallet_txn_id_points_to_missing_tx",
      count: missingTxnForWalletFlag.length,
      sample: missingTxnForWalletFlag.slice(0, 5),
    });
  }
  if (staleWalletFields.length) {
    issues.push({
      kind: "wallet_fields_set_but_not_manifested",
      count: staleWalletFields.length,
      sample: staleWalletFields.slice(0, 5),
    });
  }
  if (manifestedNoAwb.length) {
    issues.push({
      kind: "manifested_status_without_awb",
      count: manifestedNoAwb.length,
      sample: manifestedNoAwb.slice(0, 5),
    });
  }

  const duplicateAssignRisk = awbNoWalletFields.length;
  const assignBlockedByAwbGuard = duplicateAssignRisk;

  console.log(
    JSON.stringify(
      {
        companyID,
        readOnly: true,
        wallet: {
          balance: wallet?.balance ?? null,
          transactionCount: txCount,
        },
        orders: {
          total: orders.length,
          withWalletDeductedAt: orders.filter((o) => o.walletDeductedAt).length,
          withWalletTransactionId: orders.filter((o) => o.walletTransactionId).length,
          awbAssigned_walletFieldsCleared: duplicateAssignRisk,
          pendingNeverManifested: pendingNeverManifested.length,
        },
        protections: {
          assignSkipsWhenAwbPresent:
            "assignAwbCore + assignDelhiveryCodOrders + assignAwbExternal",
          duplicateDebitViaReassignBlockedWhenAwbPresent: assignBlockedByAwbGuard,
          note: "Re-debit only if AWB released and assign retried (intentional after ledger reset).",
        },
        issues,
        samples: {
          awbNoWalletFields: awbNoWalletFields.slice(0, 10),
          pendingNeverManifested: pendingNeverManifested.slice(0, 10),
        },
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});