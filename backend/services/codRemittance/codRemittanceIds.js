const CourierRemittance = require("../../models/courierRemittance.model");
const ClientRemittance = require("../../models/clientRemittance.model");

const randomSuffix = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`.toUpperCase();

const generateCourierBatchRef = async () => {
  let batchRef = `CRB-${randomSuffix()}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await CourierRemittance.exists({ batchRef });
    if (!exists) return batchRef;
    batchRef = `CRB-${randomSuffix()}`;
  }
  return batchRef;
};

const generateClientRemittanceId = async () => {
  let remittanceId = `REM-${randomSuffix()}`;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await ClientRemittance.exists({ remittanceId });
    if (!exists) return remittanceId;
    remittanceId = `REM-${randomSuffix()}`;
  }
  return remittanceId;
};

module.exports = {
  generateCourierBatchRef,
  generateClientRemittanceId,
};