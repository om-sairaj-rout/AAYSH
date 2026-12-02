const WALLET_SHIPMENT_GST_PERCENT = 18;

const round2 = (value) => Number(Number(value || 0).toFixed(2));

const applyShipmentGst = (baseAmount) => {
  const baseAmountRounded = round2(baseAmount);
  const gstAmount = round2((baseAmountRounded * WALLET_SHIPMENT_GST_PERCENT) / 100);
  const totalAmount = round2(baseAmountRounded + gstAmount);
  return {
    baseAmount: baseAmountRounded,
    gstPercent: WALLET_SHIPMENT_GST_PERCENT,
    gstAmount,
    totalAmount,
  };
};

/** Wallet debits use subtotal before fuel + ODA unless includeFuel is set. */
const computeWalletDebitFromBreakdown = (
  breakdown = {},
  odaCharge = 0,
  { includeFuel = false } = {}
) => {
  const oda = round2(odaCharge);
  const core = includeFuel
    ? round2(breakdown.finalRate ?? 0)
    : round2(breakdown.subtotalBeforeFuel ?? 0);
  return applyShipmentGst(round2(core + oda));
};

const enrichRateBreakdownWithShipmentGst = (breakdown = {}, odaCharge = 0) => {
  const oda = round2(odaCharge);
  const chargeBeforeGst = round2((breakdown.finalRate ?? breakdown.subtotalBeforeFuel ?? 0) + oda);
  const gst = applyShipmentGst(chargeBeforeGst);
  return {
    ...breakdown,
    shipmentChargeBeforeGst: gst.baseAmount,
    shipmentGstPercent: gst.gstPercent,
    shipmentGstAmount: gst.gstAmount,
    shipmentPayableWithGst: gst.totalAmount,
  };
};

module.exports = {
  WALLET_SHIPMENT_GST_PERCENT,
  round2,
  applyShipmentGst,
  computeWalletDebitFromBreakdown,
  enrichRateBreakdownWithShipmentGst,
};