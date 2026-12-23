/** RazorpayX: max 30 chars; only A–Z, a–z, 0–9 and spaces. */
const RAZORPAYX_COD_PAYOUT_NARRATION = "Aaysh COD Remittance";

const RAZORPAYX_NARRATION_MAX_LENGTH = 30;
const RAZORPAYX_NARRATION_PATTERN = /^[A-Za-z0-9 ]+$/;

const isValidRazorpayXPayoutNarration = (narration) => {
  const value = String(narration ?? "");
  return (
    value.length > 0 &&
    value.length <= RAZORPAYX_NARRATION_MAX_LENGTH &&
    RAZORPAYX_NARRATION_PATTERN.test(value)
  );
};

module.exports = {
  RAZORPAYX_COD_PAYOUT_NARRATION,
  RAZORPAYX_NARRATION_MAX_LENGTH,
  RAZORPAYX_NARRATION_PATTERN,
  isValidRazorpayXPayoutNarration,
};