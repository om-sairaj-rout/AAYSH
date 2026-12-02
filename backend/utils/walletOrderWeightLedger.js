const WalletTransaction = require("../models/walletTransaction.model");
const {
  snapshotFromDebitMeta,
  snapshotFromFieldSnapshot,
  buildWeightSnapshot,
} = require("./walletTransactionWeightDisplay");
const { round2 } = require("./walletService");

const getLedgerWeightStateBeforeAdjustment = async (orderId) => {
  const orderKey = String(orderId);

  const lastDelta = await WalletTransaction.findOne({
    referenceType: "order_charge_delta",
    "meta.orderId": orderKey,
  })
    .sort({ createdAt: -1 })
    .lean();

  if (lastDelta?.meta?.afterSnapshot) {
    const snap = snapshotFromFieldSnapshot(lastDelta.meta.afterSnapshot);
    if (snap) {
      return {
        snapshot: snap,
        walletChargeAmount: round2(lastDelta.meta.newCharge ?? lastDelta.meta.afterSnapshot.walletChargeAmount),
        source: "last_delta_after",
      };
    }
  }

  const originalDebit = await WalletTransaction.findOne({
    referenceType: "order",
    referenceId: orderId,
  }).lean();

  const fromMeta = snapshotFromDebitMeta(originalDebit?.meta);
  if (fromMeta) {
    return {
      snapshot: fromMeta,
      walletChargeAmount: round2(originalDebit.amount),
      source: "original_debit",
    };
  }

  return null;
};

const applySnapshotToOrderLike = (orderDoc, ledgerState) => {
  if (!ledgerState?.snapshot) return orderDoc;
  const snap = ledgerState.snapshot;
  const base = orderDoc?.toObject ? orderDoc.toObject() : { ...orderDoc };
  return {
    ...base,
    weight: snap.actualWeightKg ?? snap.chargeableWeightKg,
    chargeableWeight: snap.chargeableWeightKg,
    walletChargeAmount: ledgerState.walletChargeAmount ?? base.walletChargeAmount,
  };
};

const attachWeightSnapshotToDebitMeta = (meta, order, chargeableWeight, walletChargeAmount) => {
  const weightSnapshot = buildWeightSnapshot({
    chargeableWeightKg: chargeableWeight,
    actualWeightKg:
      order?.weight != null && order?.weight !== ""
        ? round2(order.weight)
        : order?.chargeableWeight != null
          ? round2(order.chargeableWeight)
          : chargeableWeight,
    zone: meta.zone,
    serviceMode: meta.service,
    externalOrderId: meta.externalOrderId || order?.externalOrderId,
    awbNumber: meta.awbNumber,
    walletChargeAmount,
  });
  return { ...meta, weightSnapshot, actualWeight: weightSnapshot.actualWeightKg };
};

module.exports = {
  getLedgerWeightStateBeforeAdjustment,
  applySnapshotToOrderLike,
  attachWeightSnapshotToDebitMeta,
};