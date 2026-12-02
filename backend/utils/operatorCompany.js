/**
 * Aaysh Express operator company (Delhivery warehouses, shared logistics config).
 * Configured via AAYSH_OPERATOR_COMPANY_ID — never use the client's companyID for operator resources.
 */
const normalizeCompanyID = (value) =>
  String(value || "").trim().toUpperCase();

const resolveConfiguredOperatorCompanyID = () => {
  const companyID = normalizeCompanyID(process.env.AAYSH_OPERATOR_COMPANY_ID);
  if (!companyID) {
    const error = new Error(
      "Operator company is not configured. Set AAYSH_OPERATOR_COMPANY_ID."
    );
    error.code = "OPERATOR_COMPANY_NOT_CONFIGURED";
    throw error;
  }
  return companyID;
};

module.exports = {
  normalizeCompanyID,
  resolveConfiguredOperatorCompanyID,
};