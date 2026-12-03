/**
 * Refund wallet debits for Delhivery orders where CMU never succeeded (no booked shipping).
 * Idempotent via reverseDelhiveryShipmentDebitIfNeeded.
 *
 * Usage:
 *   node scripts/refundFailedDelhiveryShipmentDebits.js [--order EXTERNAL_ID]
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const WalletTransaction = require("../models/walletTransaction.model");
const {
  reverseDelhiveryShipmentDebitIfNeeded,
} = require("../utils/delhiveryWalletReconciliation");

const orderFilter = (() => {
  const idx = process.argv.indexOf("--order");
  if (idx >= 0 && process.argv[idx + 1]) {
    return { externalOrderId: String(process.argv[idx + 1]).trim() };
  }
  return null;
})();

const run = async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error("MONGODB_URI not set");
    process.exit(1);
  }
  await mongoose.connect(uri);

  const orders = orderFilter
    ? await Order.find(orderFilter).lean()
    : await Order.find({ walletDeductedAt: { $ne: null } }).lean();

  let refunded = 0;
  let skipped = 0;

  for (const order of orders) {
    const shipping = await Shipping.findOne({ orderId: order._id }).lean();
    const booked =
      shipping?.delhiveryManifestStatus === "success" &&
      shipping?.courierName === "Delhivery" &&
      shipping?.awbNumber;

    if (booked) {
      skipped += 1;
      continue;
    }

    const debit = await WalletTransaction.findOne({
      referenceType: "order",
      referenceId: order._id,
      type: "debit",
    }).lean();

    if (!debit) {
      skipped += 1;
      continue;
    }

  const metaCourier = String(debit.meta?.courier || "").toLowerCase();
  const isDelhiveryDebit =
    metaCourier === "delhivery" ||
    String(debit.meta?.phase || "") === "pre_manifest";

  if (!isDelhiveryDebit && orderFilter) {
    // explicit order: still attempt reverse
  } else if (!isDelhiveryDebit && !orderFilter) {
    skipped += 1;
    continue;
  }

    const result = await reverseDelhiveryShipmentDebitIfNeeded({
      orderId: order._id,
      companyID: order.companyID,
      externalOrderId: order.externalOrderId,
    });

    console.log(
      `${order.externalOrderId}: ${result.skipped ? result.reason : result.duplicate ? "already reversed" : `refunded ₹${result.reversedAmount}`}`
    );
    if (result.success && !result.skipped && !result.duplicate) {
      refunded += 1;
    }
  }

  console.log(`Done. Refunded: ${refunded}, skipped: ${skipped}`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});