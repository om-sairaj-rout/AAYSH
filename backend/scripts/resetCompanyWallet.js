/**
 * Reset wallet ledger for a single company (backup + verification).
 *
 *   node scripts/resetCompanyWallet.js --company AAYSH-000003 --expect-name "Fiberise Fit" --execute
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Company = require("../models/company.model");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const WalletRecharge = require("../models/walletRecharge.model");
const Order = require("../models/upload/order.model");
const DelhiveryShipmentManifest = require("../models/delhiveryShipmentManifest.model");

const round2 = (v) => Number(Number(v || 0).toFixed(2));

const normalizeName = (s) =>
  String(s || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const parseArgs = () => {
  const args = process.argv.slice(2);
  const get = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : null;
  };
  return {
    companyID: String(get("--company") || "")
      .trim()
      .toUpperCase(),
    expectName: String(get("--expect-name") || "").trim(),
    execute: args.includes("--execute"),
    allowPending: args.includes("--allow-pending"),
  };
};

const run = async () => {
  const { companyID, expectName, execute, allowPending } = parseArgs();
  if (!companyID) throw new Error("--company is required");
  if (!expectName) throw new Error('--expect-name is required (e.g. "Fiberise Fit")');
  if (!execute) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          message:
            "Pass --execute to perform reset after review. No data was changed.",
          companyID,
          expectName,
        },
        null,
        2
      )
    );
    return;
  }

  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI required");
  await mongoose.connect(mongoUri);

  const company = await Company.findOne({ companyID }).lean();
  if (!company) {
    throw new Error(`Company not found: ${companyID}`);
  }
  const actualName = String(company.companyName || "").trim();
  if (normalizeName(actualName) !== normalizeName(expectName)) {
    throw new Error(
      `Company name mismatch for ${companyID}. Expected "${expectName}", found "${actualName}". Aborting.`
    );
  }

  const walletEnabled = Boolean(company.walletEnabled);

  const [wallet, txCount, rchCount, pendingRecharges] = await Promise.all([
    Wallet.findOne({ companyID }).lean(),
    WalletTransaction.countDocuments({ companyID }),
    WalletRecharge.countDocuments({ companyID }),
    WalletRecharge.find({ companyID, status: "pending" }).lean(),
  ]);

  if (pendingRecharges.length && !allowPending) {
    throw new Error(
      `${pendingRecharges.length} pending wallet recharge(s) found. Complete or cancel them, or pass --allow-pending.`
    );
  }

  const ordersWithWallet = await Order.find({
    companyID,
    $or: [
      { walletDeductedAt: { $ne: null } },
      { walletTransactionId: { $ne: null } },
      { walletChargeAmount: { $gt: 0 } },
    ],
  })
    .select("_id externalOrderId walletDeductedAt walletTransactionId walletChargeAmount")
    .lean();

  const orderWalletSnapshot = ordersWithWallet.map((o) => ({
    orderId: o._id,
    externalOrderId: o.externalOrderId,
    walletDeductedAt: o.walletDeductedAt,
    walletTransactionId: o.walletTransactionId,
    walletChargeAmount: o.walletChargeAmount,
  }));

  const [transactions, recharges] = await Promise.all([
    WalletTransaction.find({ companyID }).lean(),
    WalletRecharge.find({ companyID }).lean(),
  ]);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(__dirname, "backups");
  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(
    backupDir,
    `wallet-reset-${companyID}-${stamp}.json`
  );

  const backupPayload = {
    resetAt: new Date().toISOString(),
    companyID,
    companyName: actualName,
    walletEnabled,
    wallet,
    counts: {
      walletTransactions: transactions.length,
      walletRecharges: recharges.length,
      ordersWithWalletFields: ordersWithWallet.length,
    },
    walletTransactions: transactions,
    walletRecharges: recharges,
    orderWalletFields: orderWalletSnapshot,
  };
  fs.writeFileSync(backupPath, JSON.stringify(backupPayload, null, 2), "utf8");

  const delBefore = await DelhiveryShipmentManifest.updateMany(
    { companyID },
    {
      $set: {
        walletDebitedBeforeManifest: false,
        walletReconciliationRequired: false,
        walletReconciliationReason: "",
      },
    }
  );

  const txDelete = await WalletTransaction.deleteMany({ companyID });
  const rchDelete = await WalletRecharge.deleteMany({ companyID });

  const walletDoc = await Wallet.findOneAndUpdate(
    { companyID },
    {
      $set: {
        balance: 0,
        totalCredit: 0,
        totalDebit: 0,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const orderUpdate = await Order.updateMany(
    { companyID },
    {
      $unset: {
        walletDeductedAt: "",
        walletTransactionId: "",
      },
      $set: {
        walletChargeAmount: 0,
      },
    }
  );

  const companyAfter = await Company.findOne({ companyID })
    .select("companyID companyName walletEnabled")
    .lean();

  const verify = {
    walletBalance: round2((await Wallet.findOne({ companyID }).lean())?.balance),
    txRemaining: await WalletTransaction.countDocuments({ companyID }),
    rchRemaining: await WalletRecharge.countDocuments({ companyID }),
    ordersWithWalletTxnId: await Order.countDocuments({
      companyID,
      walletTransactionId: { $ne: null },
    }),
    ordersWithWalletDeductedAt: await Order.countDocuments({
      companyID,
      walletDeductedAt: { $ne: null },
    }),
  };

  let txNet = 0;
  const txsAfter = await WalletTransaction.find({ companyID }).lean();
  txsAfter.forEach((tx) => {
    const amt = round2(tx.amount);
    if (tx.type === "credit") txNet += amt;
    if (tx.type === "debit") txNet -= amt;
  });
  txNet = round2(txNet);
  const reconcileOk =
    verify.walletBalance === 0 &&
    verify.txRemaining === 0 &&
    verify.rchRemaining === 0 &&
    Math.abs(verify.walletBalance - txNet) < 0.01;

  console.log(
    JSON.stringify(
      {
        success: true,
        company: companyAfter,
        walletEnabledPreserved: companyAfter?.walletEnabled === walletEnabled,
        backupFile: backupPath,
        pendingRechargesBlocked: pendingRecharges.length,
        deleted: {
          walletTransactions: txDelete.deletedCount,
          walletRecharges: rchDelete.deletedCount,
        },
        updated: {
          wallet: {
            balance: round2(walletDoc.balance),
            totalCredit: round2(walletDoc.totalCredit),
            totalDebit: round2(walletDoc.totalDebit),
          },
          ordersClearedWalletFields: orderUpdate.modifiedCount,
          delhiveryManifestWalletFlagsCleared: delBefore.modifiedCount,
        },
        preResetCounts: backupPayload.counts,
        postResetVerification: {
          ...verify,
          transactionNet: txNet,
          reconciliationNoDiscrepancy: reconcileOk,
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