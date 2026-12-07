const maskAccountNumber = (accountNumber = "") => {
  const digits = String(accountNumber).replace(/\s/g, "");
  if (digits.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
};

const sanitizeBankPayload = (body = {}) => ({
  accountHolderName: String(body.accountHolderName || "").trim(),
  bankName: String(body.bankName || "").trim(),
  accountNumber: String(body.accountNumber || "").replace(/\s/g, ""),
  ifscCode: String(body.ifscCode || "").trim().toUpperCase(),
  accountType: body.accountType === "savings" ? "savings" : "current",
});

module.exports = { maskAccountNumber, sanitizeBankPayload };