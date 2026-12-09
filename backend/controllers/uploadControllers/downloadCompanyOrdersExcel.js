const XLSX = require("xlsx");

const Order = require("../../models/upload/order.model");
const Shipping = require("../../models/upload/shipping.model");
const Company = require("../../models/company.model");
const {
  buildOrderScopeForCompany,
  FINAL_STATUS_UPDATE_EXCLUDED_STATUSES,
} = require("../../utils/companyScope");

const formatAddressLine = (parts) =>
  parts.filter((part) => part !== null && part !== undefined && String(part).trim()).join(", ");

const buildFromAddress = (order, shipping, company) => {
  if (shipping?.pickupLocation) {
    return String(shipping.pickupLocation).trim();
  }

  const companyAddress = formatAddressLine([
    company?.address,
    company?.city,
    company?.state,
    company?.zip_code,
  ]);

  if (companyAddress) return companyAddress;

  return formatAddressLine([order.consignorName, order.pickupPincode]);
};

const buildToAddress = (order) =>
  formatAddressLine([
    order.address,
    order.address2,
    order.destinationCity,
    order.destinationState,
    order.destinationPincode,
  ]);

const downloadCompanyOrdersExcel = async (req, res) => {
  try {
    const { companyID } = req.params;
    const normalizedCompanyID = String(companyID).trim().toUpperCase();

    if (req.user?.role !== "admin") {
      const userCompany = String(req.user?.companyID || "")
        .trim()
        .toUpperCase();
      if (!userCompany || userCompany !== normalizedCompanyID) {
        return res.status(403).json({
          success: false,
          message: "You cannot download orders for another company.",
        });
      }
    }

    const company = await Company.findOne({
      companyID: normalizedCompanyID,
    })
      .select("companyID companyName address city state zip_code")
      .lean();

    if (!company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const orders = await Order.find(buildOrderScopeForCompany(company.companyID));

    const excelData = [];

    for (const order of orders) {
      const shipping = await Shipping.findOne({
        orderId: order._id,
      });

      if (!shipping || !shipping.awbNumber) {
        continue;
      }

      if (FINAL_STATUS_UPDATE_EXCLUDED_STATUSES.includes(shipping.shippingStatus)) {
        continue;
      }

      excelData.push({
        "AWB Number": shipping.awbNumber,
        From: buildFromAddress(order, shipping, company),
        To: buildToAddress(order),
        "Current Status": shipping.shippingStatus,
        "New Status": "",
        Location: "",
        "Failure Reason": "",
        Remarks: "",
        "Tracking Date & Time": "",
      });
    }

    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Tracking Update");

    const buffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    });

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename=tracking-update-${company.companyID}.xlsx`
    );

    return res.send(buffer);
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = downloadCompanyOrdersExcel;
