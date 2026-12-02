const round2 = (value) => Number(Number(value || 0).toFixed(2));

const buildWeightSnapshot = ({
  chargeableWeightKg,
  actualWeightKg,
  zone,
  serviceMode,
  externalOrderId,
  awbNumber,
  walletChargeAmount,
}) => {
  const cw = round2(chargeableWeightKg);
  const aw = round2(actualWeightKg ?? chargeableWeightKg);
  return {
    chargeableWeightKg: cw,
    actualWeightKg: aw,
    zone: zone || "",
    serviceMode: serviceMode || "",
    externalOrderId: externalOrderId || "",
    awbNumber: awbNumber || "",
    walletChargeAmount: walletChargeAmount != null ? round2(walletChargeAmount) : null,
    recordedAt: new Date().toISOString(),
  };
};

const snapshotFromDebitMeta = (meta = {}) => {
  if (!meta || typeof meta !== "object") return null;
  if (meta.weightSnapshot && meta.weightSnapshot.chargeableWeightKg != null) {
    return meta.weightSnapshot;
  }
  if (meta.chargeableWeight != null) {
    return buildWeightSnapshot({
      chargeableWeightKg: meta.chargeableWeight,
      actualWeightKg: meta.actualWeight ?? meta.weight ?? meta.chargeableWeight,
      zone: meta.zone,
      serviceMode: meta.service,
      externalOrderId: meta.externalOrderId,
      awbNumber: meta.awbNumber,
      walletChargeAmount: null,
    });
  }
  return null;
};

const snapshotFromFieldSnapshot = (snap) => {
  if (!snap || snap.chargeableWeight == null) return null;
  return buildWeightSnapshot({
    chargeableWeightKg: snap.chargeableWeight,
    actualWeightKg: snap.weight ?? snap.chargeableWeight,
    zone: snap.zone,
    serviceMode: snap.serviceMode,
    externalOrderId: snap.externalOrderId,
    awbNumber: snap.awbNumber,
    walletChargeAmount: snap.walletChargeAmount,
  });
};

const weightKgToGramLabel = (kg) => {
  if (kg == null || !Number.isFinite(Number(kg))) return "Not available";
  const gm = Math.round(Number(kg) * 1000);
  if (gm <= 0) return "Not available";
  return `${gm} gm`;
};

const resolveTransactionDisplayWeightKg = (row) => {
  const meta = row.meta || {};
  if (meta.weightSnapshot?.chargeableWeightKg != null) {
    return round2(meta.weightSnapshot.chargeableWeightKg);
  }
  if (row.referenceType === "order" && meta.chargeableWeight != null) {
    return round2(meta.chargeableWeight);
  }
  if (row.referenceType === "order_charge_delta" || row.category === "adjustment") {
    if (meta.newChargeableWeight != null) return round2(meta.newChargeableWeight);
    if (meta.afterSnapshot?.chargeableWeight != null) {
      return round2(meta.afterSnapshot.chargeableWeight);
    }
    if (meta.chargeableWeight != null) return round2(meta.chargeableWeight);
  }
  if (meta.chargeableWeight != null) return round2(meta.chargeableWeight);
  return null;
};

/**
 * Repairs weight mismatch view when before/after snapshots were taken after the order document
 * was already mutated (e.g. updateOrder before wallet adjustment).
 */
const buildWeightMismatchView = (row, { originalDebitMeta, priorDeltaAfterSnapshot } = {}) => {
  const meta = row.meta || {};
  let beforeSnapshot = meta.beforeSnapshot || null;
  let afterSnapshot = meta.afterSnapshot || null;

  const prevCharge = meta.previousCharge != null ? round2(meta.previousCharge) : null;
  const nextCharge = meta.newCharge != null ? round2(meta.newCharge) : null;

  let prevCw =
    beforeSnapshot?.chargeableWeight != null
      ? round2(beforeSnapshot.chargeableWeight)
      : meta.previousChargeableWeight != null
        ? round2(meta.previousChargeableWeight)
        : null;
  let nextCw =
    afterSnapshot?.chargeableWeight != null
      ? round2(afterSnapshot.chargeableWeight)
      : meta.newChargeableWeight != null
        ? round2(meta.newChargeableWeight)
        : meta.chargeableWeight != null
          ? round2(meta.chargeableWeight)
          : null;

  let prevActual =
    beforeSnapshot?.weight != null
      ? round2(beforeSnapshot.weight)
      : meta.previousActualWeight != null
        ? round2(meta.previousActualWeight)
        : null;
  let nextActual =
    afterSnapshot?.weight != null
      ? round2(afterSnapshot.weight)
      : meta.newActualWeight != null
        ? round2(meta.newActualWeight)
        : null;

  const chargeDiff =
    prevCharge != null && nextCharge != null ? round2(nextCharge - prevCharge) : null;
  const cwLooksStale =
    prevCw != null &&
    nextCw != null &&
    Math.abs(round2(nextCw - prevCw)) < 0.0001 &&
    chargeDiff != null &&
    Math.abs(chargeDiff) > 0.009;

  if (cwLooksStale) {
    const ledgerBefore =
      snapshotFromFieldSnapshot(priorDeltaAfterSnapshot) ||
      snapshotFromDebitMeta(originalDebitMeta);
    if (ledgerBefore) {
      prevCw = ledgerBefore.chargeableWeightKg;
      prevActual = ledgerBefore.actualWeightKg;
    } else if (originalDebitMeta?.chargeableWeight != null) {
      prevCw = round2(originalDebitMeta.chargeableWeight);
      prevActual = round2(
        originalDebitMeta.actualWeight ??
          originalDebitMeta.weight ??
          originalDebitMeta.chargeableWeight
      );
    } else {
      prevCw = null;
      prevActual = null;
    }
    if (meta.newChargeableWeight != null) {
      nextCw = round2(meta.newChargeableWeight);
    } else if (meta.chargeableWeight != null) {
      nextCw = round2(meta.chargeableWeight);
    }
    if (meta.newActualWeight != null) {
      nextActual = round2(meta.newActualWeight);
    } else if (nextCw != null) {
      nextActual = nextCw;
    }
  }

  if (prevCw == null && nextCw == null && prevCharge == null) {
    return null;
  }

  const cwDiff =
    prevCw != null && nextCw != null ? round2(nextCw - prevCw) : null;
  const actualDiff =
    prevActual != null && nextActual != null ? round2(nextActual - prevActual) : null;

  return {
    previousChargeableWeightKg: prevCw,
    updatedChargeableWeightKg: nextCw,
    chargeableWeightDiffKg: cwDiff,
    previousActualWeightKg: prevActual,
    updatedActualWeightKg: nextActual,
    actualWeightDiffKg: actualDiff,
    previousChargeInr: prevCharge,
    updatedChargeInr: nextCharge,
    chargeDiffInr: chargeDiff,
    additionalDebitInr:
      row.type === "debit" && row.referenceType === "order_charge_delta"
        ? round2(row.amount)
        : chargeDiff != null && chargeDiff > 0
          ? chargeDiff
          : null,
    weightsUnavailable:
      prevCw == null && nextCw == null && prevActual == null && nextActual == null,
  };
};

module.exports = {
  buildWeightSnapshot,
  snapshotFromDebitMeta,
  snapshotFromFieldSnapshot,
  weightKgToGramLabel,
  resolveTransactionDisplayWeightKg,
  buildWeightMismatchView,
};