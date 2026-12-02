require("dotenv").config();
const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const WalletTransaction = require("../models/walletTransaction.model");
const {
  buildWeightMismatchView,
  resolveTransactionDisplayWeightKg,
  weightKgToGramLabel,
} = require("../utils/walletTransactionWeightDisplay");

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const order = await Order.findOne({ externalOrderId: "ORD100419" }).lean();
  const txs = await WalletTransaction.find({
    $or: [{ referenceId: order._id }, { "meta.orderId": String(order._id) }],
  })
    .sort({ createdAt: 1 })
    .lean();
  const original = txs.find((t) => t.referenceType === "order");
  const delta = txs.find((t) => t.referenceType === "order_charge_delta");
  console.log(
    JSON.stringify(
      {
        originalWeightLabel: weightKgToGramLabel(
          resolveTransactionDisplayWeightKg(original)
        ),
        deltaWeightLabel: weightKgToGramLabel(resolveTransactionDisplayWeightKg(delta)),
        mismatch: buildWeightMismatchView(delta, { originalDebitMeta: original?.meta }),
      },
      null,
      2
    )
  );
  await mongoose.disconnect();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});