const XLSX = require("xlsx");

const buildCodRemittanceCourierTemplateBuffer = () => {
  const headers = [
    "AWB Number",
    "COD Amount Received",
    "Order ID",
    "Courier Name",
    "Payment Date",
    "UTR / Payment Reference",
    "Remarks",
  ];

  const sampleRows = [
    {
      "AWB Number": "SAMPLE-AWB-0001",
      "COD Amount Received": 1299,
      "Order ID": "ORD-SAMPLE-1",
      "Courier Name": "Delhivery",
      "Payment Date": "2026-01-15",
      "UTR / Payment Reference": "NEFT123456",
      "Remarks": "Sample row — delete before upload",
    },
  ];

  const dataSheet = XLSX.utils.json_to_sheet([...sampleRows], { header: headers });
  dataSheet["!cols"] = [
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 22 },
    { wch: 28 },
  ];

  const instructions = [
    ["COD Courier Settlement Upload — Instructions"],
    [""],
    ["Required columns"],
    ["AWB Number", "Must match an existing delivered COD shipment AWB in Aaysh Express."],
    ["COD Amount Received", "Numeric. Must match the order COD amount for auto-match."],
    [""],
    ["Optional columns"],
    ["Order ID", "For your reference only; matching uses AWB."],
    ["Courier Name", "For your reference only."],
    ["Payment Date", "Date courier payment was received (YYYY-MM-DD)."],
    ["UTR / Payment Reference", "Bank / NEFT reference from courier settlement."],
    ["Remarks", "Internal notes."],
    [""],
    ["Upload process"],
    ["1", "Delete sample rows from the Data sheet before uploading."],
    ["2", "Upload the file — review the preview for mismatches and duplicates."],
    ["3", "Confirm matches, then verify bank receipt to mark orders Ready for Payout."],
    ["4", "Pay / Bulk Pay uses RazorpayX after courier payment is confirmed."],
  ];

  const instructionSheet = XLSX.utils.aoa_to_sheet(instructions);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, dataSheet, "Data");
  XLSX.utils.book_append_sheet(wb, instructionSheet, "Instructions");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};

const buildCourierSettlementErrorReportBuffer = (items = []) => {
  const rows = items
    .filter((i) => i.matchType !== "matched")
    .map((i) => ({
      "AWB Number": i.awbNumber || "",
      "COD Amount Received": i.codAmount ?? "",
      "Match Type": i.matchType || "",
      Reason: i.message || "",
    }));

  const sheet = XLSX.utils.json_to_sheet(
    rows.length ? rows : [{ "AWB Number": "", Reason: "No errors" }]
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Errors");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
};

module.exports = {
  buildCodRemittanceCourierTemplateBuffer,
  buildCourierSettlementErrorReportBuffer,
};