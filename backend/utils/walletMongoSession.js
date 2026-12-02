const mongoose = require("mongoose");

const MAX_TRANSACTION_RETRIES = 4;

const isTransactionNotSupportedError = (error) => {
  const message = String(error?.message || "");
  return (
    error?.code === 20 ||
    error?.codeName === "IllegalOperation" ||
    message.includes("Transaction numbers are only allowed") ||
    message.includes("ReplicaSet") ||
    message.includes("replica set")
  );
};

const isTransientTransactionError = (error) => {
  if (error?.code === 11000 || error?.codeName === "DuplicateKey") return false;
  if (error?.errorLabels?.has?.("TransientTransactionError")) return true;
  if (error?.code === 112 || error?.codeName === "WriteConflict") return true;
  const message = String(error?.message || "");
  return message.includes("Write conflict");
};

/**
 * Runs work inside a MongoDB transaction when the deployment supports it.
 * Falls back to a non-transactional session (work(session|null)) on standalone MongoDB.
 */
const runInWalletTransaction = async (work) => {
  for (let attempt = 0; attempt < MAX_TRANSACTION_RETRIES; attempt += 1) {
    const session = await mongoose.startSession();
    let transactionStarted = false;

    try {
      try {
        session.startTransaction();
        transactionStarted = true;
      } catch (startError) {
        if (!isTransactionNotSupportedError(startError)) {
          throw startError;
        }
        const result = await work(null);
        return { result, usedTransaction: false };
      }

      const result = await work(session);
      await session.commitTransaction();
      return { result, usedTransaction: true };
    } catch (error) {
      if (transactionStarted) {
        await session.abortTransaction().catch(() => {});
      }
      if (
        isTransientTransactionError(error) &&
        attempt < MAX_TRANSACTION_RETRIES - 1
      ) {
        continue;
      }
      throw error;
    } finally {
      session.endSession();
    }
  }

  throw new Error("Wallet transaction failed after retries.");
};

const sessionOption = (session) => (session ? { session } : {});

module.exports = {
  isTransactionNotSupportedError,
  isTransientTransactionError,
  runInWalletTransaction,
  sessionOption,
};