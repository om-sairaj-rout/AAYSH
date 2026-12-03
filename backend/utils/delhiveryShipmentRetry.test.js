/**
 * Delhivery failed-attempt retry + wallet regression tests (requires MONGODB_URI).
 */
require("dotenv").config();
const assert = require("assert");
const mongoose = require("mongoose");
const DelhiveryShipmentManifest = require("../models/delhiveryShipmentManifest.model");
const DelhiveryAwb = require("../models/delhiveryAwb.model");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const {
  acquireManifestLock,
  finalizeManifestWithLock,
  markCmuRequestSent,
  clearExpiredRunningManifest,
} = require("../services/delhivery/delhiveryManifestLock");
const {
  buildTerminalFailureManifestPatch,
} = require("../services/delhivery/delhiveryManifestRetryState");
const {
  claimDelhiveryAwbsForOrder,
  releaseClaimedDelhiveryAwbs,
  countUnclaimedAvailableDelhiveryAwbs,
} = require("../services/delhivery/delhiveryAwbAssignment");
const cmuVerify = require("../services/delhivery/delhiveryCmuOutcomeVerify");
const { debitForOrder, getWalletSummary } = require("./walletService");

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.log("delhiveryShipmentRetry.test.js: skipped (MONGODB_URI not set)");
    return;
  }

  await mongoose.connect(mongoUri);

  const orderId = new mongoose.Types.ObjectId();
  const companyID = "RETRY-TEST-CO";
  const externalOrderId = `RETRY-${Date.now()}`;
  const awbNumber = `TST${Date.now()}`;

  try {
    await DelhiveryShipmentManifest.deleteMany({ orderId });
    await DelhiveryAwb.deleteOne({ awbNumber });

    await DelhiveryShipmentManifest.create({
      orderId,
      companyID,
      externalOrderId,
      manifestStatus: "failed",
      cmuRequestSentAt: new Date(),
      masterAwb: "OLD-WB",
      lastError: "Incorrect phone number",
      delhiveryResponse: { packages: [{ status: "Fail" }] },
    });

    const lock1 = await acquireManifestLock(orderId, companyID, externalOrderId);
    assert.strictEqual(lock1.locked, true);
    assert.strictEqual(lock1.manifest.cmuRequestSentAt, null);
    assert.strictEqual(lock1.manifest.masterAwb, "");
    assert.ok(markCmuRequestSent(lock1.manifest._id, lock1.lockOwnerToken));

    await finalizeManifestWithLock(
      lock1.manifest._id,
      lock1.lockOwnerToken,
      buildTerminalFailureManifestPatch("Incorrect phone number(s)")
    );

    const lock2 = await acquireManifestLock(orderId, companyID, externalOrderId);
    assert.strictEqual(lock2.locked, true);
    assert.strictEqual(lock2.manifest.cmuRequestSentAt, null);
    assert.ok(markCmuRequestSent(lock2.manifest._id, lock2.lockOwnerToken));

    await finalizeManifestWithLock(
      lock2.manifest._id,
      lock2.lockOwnerToken,
      buildTerminalFailureManifestPatch("Still bad phone")
    );

    const lock3 = await acquireManifestLock(orderId, companyID, externalOrderId);
    assert.strictEqual(lock3.locked, true);
    assert.ok(markCmuRequestSent(lock3.manifest._id, lock3.lockOwnerToken));

    await finalizeManifestWithLock(lock3.manifest._id, lock3.lockOwnerToken, {
      manifestStatus: "success",
      masterAwb: awbNumber,
      lastError: "",
      cmuRequestSentAt: null,
    });

    const lockDup = await acquireManifestLock(orderId, companyID, externalOrderId);
    assert.strictEqual(lockDup.locked, false);
    assert.strictEqual(lockDup.awbNumber, awbNumber);

  assert.strictEqual(lockDup.duplicate, true);

    const poolOrder = new mongoose.Types.ObjectId();
    const poolAwbNumber = `POOL${Date.now()}`;
    const poolAwb = await DelhiveryAwb.create({
      awbNumber: poolAwbNumber,
      source: "single",
      status: "available",
    });

    const claim = await claimDelhiveryAwbsForOrder(poolOrder, 1);
    assert.strictEqual(claim.success, true);
    const claimedWaybill = claim.masterAwb;
    const claimedAwbId = claim.awbs[0].awbId;

    await releaseClaimedDelhiveryAwbs([claimedAwbId]);
    const availableAfterFail = await DelhiveryAwb.findById(claimedAwbId).lean();
    assert.ok(!availableAfterFail.assignedOrder);

    let verifyCalls = 0;
    const verifyBefore = cmuVerify.verifyDelhiveryWaybillsExist;
    cmuVerify.verifyDelhiveryWaybillsExist = async (waybills) => {
      verifyCalls += 1;
      if (verifyCalls === 1) {
        return { ok: true, noneExist: true, allExist: false };
      }
      return { ok: true, allExist: true, noneExist: false };
    };
    try {
      const first = await cmuVerify.verifyDelhiveryWaybillsExist([claimedWaybill]);
      assert.strictEqual(first.noneExist, true);
      const second = await cmuVerify.verifyDelhiveryWaybillsExist([claimedWaybill]);
      assert.strictEqual(second.allExist, true);
      assert.strictEqual(verifyCalls, 2);
    } finally {
      cmuVerify.verifyDelhiveryWaybillsExist = verifyBefore;
    }

    const walletCompany = `WALLET-RETRY-${Date.now()}`;
    const walletOrder = new mongoose.Types.ObjectId();
    await Wallet.create({
      companyID: walletCompany,
      balance: 500,
      totalCredit: 500,
      totalDebit: 0,
    });

    const simulateManifest = (success) => ({
      success,
      error: success ? undefined : "CMU rejected",
      awbNumber: success ? "WB-SUCCESS" : undefined,
    });

    const attempt = async (manifestResult) => {
      if (!manifestResult.success) return { debited: false };
      const debit = await debitForOrder({
        companyID: walletCompany,
        orderId: walletOrder,
        amount: 50,
        description: "Delhivery ship",
        meta: { courier: "Delhivery" },
      });
      return { debited: debit.success && !debit.duplicate };
    };

    const failAttempt = await attempt(simulateManifest(false));
    assert.strictEqual(failAttempt.debited, false);

    const successAttempt = await attempt(simulateManifest(true));
    assert.strictEqual(successAttempt.debited, true);

    const dupAttempt = await attempt(simulateManifest(true));
    assert.strictEqual(dupAttempt.debited, false);

    const txCount = await WalletTransaction.countDocuments({
      referenceType: "order",
      referenceId: walletOrder,
      type: "debit",
    });
    assert.strictEqual(txCount, 1);

    const summary = await getWalletSummary(walletCompany);
    assert.strictEqual(summary.balance, 450);

    const timeoutOrder = new mongoose.Types.ObjectId();
    await DelhiveryShipmentManifest.create({
      orderId: timeoutOrder,
      companyID,
      externalOrderId: `TO-${Date.now()}`,
      manifestStatus: "running",
      lockOwnerToken: "tok-expired",
      lockExpiresAt: new Date(Date.now() - 60_000),
      requestSnapshot: { attemptWaybills: ["VERIFY-WB-1"] },
    });

    const expired = await DelhiveryShipmentManifest.findOne({
      orderId: timeoutOrder,
    }).lean();
    const cleared = await clearExpiredRunningManifest(expired);
    assert.strictEqual(cleared.manifestStatus, "failed");
    assert.strictEqual(cleared.cmuRequestSentAt, null);
    assert.strictEqual(cleared.lockOwnerToken, "");

    const retryLock = await acquireManifestLock(
      timeoutOrder,
      companyID,
      expired.externalOrderId
    );
    assert.strictEqual(retryLock.locked, true);
    assert.ok(markCmuRequestSent(retryLock.manifest._id, retryLock.lockOwnerToken));

    await DelhiveryShipmentManifest.deleteMany({
      orderId: { $in: [orderId, timeoutOrder] },
    });
    await DelhiveryAwb.deleteMany({
      awbNumber: { $in: [awbNumber, poolAwbNumber] },
    });
    await Wallet.deleteMany({ companyID: walletCompany });
    await WalletTransaction.deleteMany({ companyID: walletCompany });
  } catch (err) {
    throw err;
  } finally {
    await mongoose.disconnect();
  }

  console.log("delhiveryShipmentRetry.test.js: all assertions passed");
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});