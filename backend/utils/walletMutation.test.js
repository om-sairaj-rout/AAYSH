/**
 * Wallet mutation regression tests (duplicate / concurrent debits).
 * Requires MONGODB_URI; cleans up test company data afterward.
 */
require("dotenv").config();
const assert = require("assert");
const mongoose = require("mongoose");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const {
  applyWalletMutation,
  debitForOrder,
  getWalletSummary,
} = require("./walletService");

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.log("walletMutation.test.js: skipped (MONGODB_URI not set)");
    return;
  }

  await mongoose.connect(mongoUri);
  await WalletTransaction.syncIndexes();

  const companyID = `WALLET-TEST-${Date.now()}`;
  const orderA = new mongoose.Types.ObjectId();
  const orderB = new mongoose.Types.ObjectId();
  const orderDup = new mongoose.Types.ObjectId();

  try {
    await Wallet.create({
      companyID,
      balance: 200,
      totalCredit: 200,
      totalDebit: 0,
    });

    const invalidCategory = await applyWalletMutation({
      companyID,
      type: "credit",
      amount: 10,
      category: "not_a_real_category",
      description: "should fail",
    }).catch((err) => err);

    assert.ok(invalidCategory);

    const summaryAfterFail = await getWalletSummary(companyID);
    assert.strictEqual(summaryAfterFail.balance, 200);

    const [debit1, debit2] = await Promise.all([
      debitForOrder({
        companyID,
        orderId: orderA,
        amount: 60,
        description: "parallel A",
      }),
      debitForOrder({
        companyID,
        orderId: orderB,
        amount: 60,
        description: "parallel B",
      }),
    ]);

    assert.strictEqual(debit1.success, true);
    assert.strictEqual(debit2.success, true);

    const summaryAfterParallel = await getWalletSummary(companyID);
    assert.strictEqual(summaryAfterParallel.balance, 80);

    const [dup1, dup2, dup3] = await Promise.all([
      debitForOrder({
        companyID,
        orderId: orderDup,
        amount: 25,
        description: "dup race 1",
      }),
      debitForOrder({
        companyID,
        orderId: orderDup,
        amount: 25,
        description: "dup race 2",
      }),
      debitForOrder({
        companyID,
        orderId: orderDup,
        amount: 25,
        description: "dup race 3",
      }),
    ]);

    const dupSuccessCount = [dup1, dup2, dup3].filter((r) => r.success).length;
    assert.strictEqual(dupSuccessCount, 3);
    const dupTxIds = new Set(
      [dup1, dup2, dup3].map((r) => String(r.transaction?._id || r.transaction?.id))
    );
    assert.strictEqual(dupTxIds.size, 1);

    const dupRows = await WalletTransaction.countDocuments({
      companyID,
      referenceType: "order",
      referenceId: orderDup,
    });
    assert.strictEqual(dupRows, 1);

    const summaryAfterDup = await getWalletSummary(companyID);
    assert.strictEqual(summaryAfterDup.balance, 55);

    console.log("walletMutation.test.js: all assertions passed");
  } finally {
    await WalletTransaction.deleteMany({ companyID });
    await Wallet.deleteMany({ companyID });
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});