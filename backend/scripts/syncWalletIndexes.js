/**
 * Ensures wallet-related MongoDB indexes (including order debit idempotency) exist.
 *   node scripts/syncWalletIndexes.js
 */
require("dotenv").config();
const mongoose = require("mongoose");
const WalletTransaction = require("../models/walletTransaction.model");
const Wallet = require("../models/wallet.model");
const WalletRecharge = require("../models/walletRecharge.model");

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI required");
  await mongoose.connect(mongoUri);

  const results = {
    walletTransaction: await WalletTransaction.syncIndexes(),
    wallet: await Wallet.syncIndexes(),
    walletRecharge: await WalletRecharge.syncIndexes().catch((err) => ({
      error: err.message,
    })),
  };

  console.log(JSON.stringify(results, null, 2));
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});