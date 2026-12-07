const CodRemittanceAuditLog = require("../../models/codRemittanceAuditLog.model");

const logCodRemittanceAudit = async ({
  action,
  entityType,
  entityId,
  companyID,
  performedBy,
  metadata,
}) => {
  try {
    await CodRemittanceAuditLog.create({
      action,
      entityType,
      entityId: entityId ? String(entityId) : "",
      companyID: companyID || "",
      performedBy: performedBy || null,
      metadata: metadata || {},
    });
  } catch (err) {
    console.error("[cod-remittance-audit]", err.message);
  }
};

module.exports = { logCodRemittanceAudit };