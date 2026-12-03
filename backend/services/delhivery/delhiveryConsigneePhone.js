const normalizePhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits.length >= 10 ? digits.slice(-10) : "";
};

const resolveConsigneePhone = (order) =>
  normalizePhone(
    order?.billingPhone ||
      order?.billingAlternatePhone ||
      order?.consigneePhone ||
      order?.phone
  );

/** Minimum for CMU: normalized 10-digit phone (same as order create / Excel upload). */
const validateDelhiveryConsigneePhone = (order) => {
  const phone = resolveConsigneePhone(order);
  if (!phone || !/^\d{10}$/.test(phone)) {
    return {
      ok: false,
      message: "Customer phone number must be 10 digits for Delhivery.",
    };
  }
  return { ok: true, phone };
};

module.exports = {
  normalizePhone,
  resolveConsigneePhone,
  validateDelhiveryConsigneePhone,
};