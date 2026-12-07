const XLSX = require("xlsx");

const settlementsToWorkbook = (rows, { sheetName = "COD Remittance" } = {}) => {
  const data = rows.map((r) => ({
    "Order ID": r.externalOrderId || "",
    "AWB Number": r.awbNumber || "",
    "Company Name": r.companyName || "",
    "Courier Name": r.courierName || "",
    "COD Amount": r.codAmount ?? 0,
    "Shipment Status": r.shippingStatus || "",
    "Delivery Date": r.deliveredAt ? new Date(r.deliveredAt) : "",
    "Courier Settlement Status": r.courierSettlementStatus || "",
    "Client Remittance Status": r.clientRemittanceStatus || "",
    "Remittance ID": r.remittanceId || "",
    "Remittance Date": r.remittedAt ? new Date(r.remittedAt) : "",
    UTR: r.utrNumber || "",
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
};

module.exports = { settlementsToWorkbook };