/**
 * Read-only wallet reconciliation: wallet.balance vs sum(transaction credits - debits).
 *   node scripts/walletReconcileAudit.js
 *   node scripts/walletReconcileAudit.js --company AAYSH-000008
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const Order = require("../models/upload/order.model");
const Company = require("../models/company.model");

const round2 = (v) => Number(Number(v || 0).toFixed(2));

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI required");
  await mongoose.connect(mongoUri);

  const args = process.argv.slice(2);
  const companyIdx = args.indexOf("--company");
  const companyFilter =
    companyIdx >= 0 && args[companyIdx + 1]
      ? String(args[companyIdx + 1]).trim().toUpperCase()
      : null;

  let companyIds = null;
  if (!companyFilter) {
    const enabled = await Company.find({ walletEnabled: true })
      .select("companyID")
      .lean();
    companyIds = enabled.map((c) => String(c.companyID || "").trim().toUpperCase()).filter(Boolean);
  }

  const walletQuery = companyFilter
    ? { companyID: companyFilter }
  : companyIds?.length
      ? { companyID: { $in: companyIds } }
      : {};
  const wallets = await Wallet.find(walletQuery).lean();

  const issues = [];

  for (const wallet of wallets) {
    const txs = await WalletTransaction.find({ companyID: wallet.companyID }).lean();
    let net = 0;
    txs.forEach((tx) => {
      const amt = round2(tx.amount);
      if (tx.type === "credit") net += amt;
      if (tx.type === "debit") net -= amt;
    });
  net = round2(net);
    const balance = round2(wallet.balance);
    if (Math.abs(balance - net) > 0.01) {
      issues.push({
        companyID: wallet.companyID,
        walletBalance: balance,
        txNet: net,
        diff: round2(balance - net),
        txCount: txs.length,
      });
    }

    const orders = await Order.find({
      companyID: wallet.companyID,
      walletDeductedAt: { $ne: null },
    })
      .select("_id externalOrderId walletTransactionId walletChargeAmount")
      .lean();
    for (const order of orders) {
      if (!order.walletTransactionId) {
        issues.push({
          kind: "order_missing_wallet_tx_id",
          companyID: wallet.companyID,
          externalOrderId: order.externalOrderId,
          orderId: order._id,
        });
        continue;
      }
      const tx = await WalletTransaction.findById(order.walletTransactionId).lean();
      if (!tx) {
        issues.push({
          kind: "order_wallet_tx_not_found",
          companyID: wallet.companyID,
          externalOrderId: order.externalOrderId,
          walletTransactionId: order.walletTransactionId,
        });
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        scope: companyFilter
          ? { company: companyFilter }
          : { walletEnabledCompanies: companyIds?.length || 0 },
        walletsChecked: wallets.length,
        issueCount: issues.length,
        issues,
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