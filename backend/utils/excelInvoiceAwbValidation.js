const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");

const normalizeAwb = (value) =>
  String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");

const collectAwbRowsFromMatrix = ({
  matrix,
  columnMap,
  headerIndex,
  formatCellText,
  isLikelyHeaderRepeatRow,
}) => {
  const rows = [];
  for (let i = headerIndex + 1; i < matrix.length; i += 1) {
    const row = matrix[i] || [];
    const awb = formatCellText(row[columnMap.awb]);
    if (!awb) continue;
    if (isLikelyHeaderRepeatRow(awb, row, columnMap)) continue;
    rows.push({ awb, rowNumber: i + 1 });
  }
  return rows;
};

const buildAwbOwnershipErrors = ({ awbRows, companyID, ownerByAwb }) => {
  const normalizedCompanyID = String(companyID || "").trim().toUpperCase();
  const errors = [];

  for (const { awb, rowNumber } of awbRows) {
    const key = normalizeAwb(awb);
    if (!key) continue;
    const owner = ownerByAwb.get(key);
    if (owner && owner !== normalizedCompanyID) {
      errors.push({
        awb: key,
        rowNumber,
        message: `Row ${rowNumber}: AWB ${key} belongs to company ${owner}, not the selected company ${normalizedCompanyID}.`,
      });
    }
  }

  return errors;
};

const loadAwbOwnershipMap = async (awbKeys) => {
  const unique = [...new Set(awbKeys.filter(Boolean))];
  const map = new Map();
  if (!unique.length) return map;

  const shippings = await Shipping.find({ awbNumber: { $in: unique } })
    .select("awbNumber orderId")
    .lean();
  const orderIds = [
    ...new Set(shippings.map((s) => s.orderId).filter(Boolean)),
  ];
  const orders = orderIds.length
    ? await Order.find({ _id: { $in: orderIds } })
        .select("_id companyID")
        .lean()
    : [];
  const orderCompany = new Map(
    orders.map((o) => [String(o._id), String(o.companyID || "").trim().toUpperCase()])
  );

  for (const shipping of shippings) {
    const awbKey = normalizeAwb(shipping.awbNumber);
    if (!awbKey) continue;
    const owner = orderCompany.get(String(shipping.orderId));
    if (owner) {
      map.set(awbKey, owner);
    }
  }

  return map;
};

const validateExcelInvoiceAwbsForCompany = async ({
  matrix,
  columnMap,
  headerIndex,
  companyID,
  formatCellText,
  isLikelyHeaderRepeatRow,
}) => {
  const awbRows = collectAwbRowsFromMatrix({
    matrix,
    columnMap,
    headerIndex,
    formatCellText,
    isLikelyHeaderRepeatRow,
  });
  const awbKeys = awbRows.map((r) => normalizeAwb(r.awb)).filter(Boolean);
  const ownerByAwb = await loadAwbOwnershipMap(awbKeys);
  const errors = buildAwbOwnershipErrors({ awbRows, companyID, ownerByAwb });
  if (!errors.length) {
    return { success: true };
  }
  const preview = errors
    .slice(0, 5)
    .map((e) => e.message)
    .join(" | ");
  return {
    success: false,
    message: `AWB company validation failed. ${preview}`,
    errors,
  };
};

module.exports = {
  normalizeAwb,
  collectAwbRowsFromMatrix,
  buildAwbOwnershipErrors,
  validateExcelInvoiceAwbsForCompany,
};