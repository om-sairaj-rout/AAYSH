const mongoose = require("mongoose");
const Shipping = require("../../models/upload/shipping.model");
const Order = require("../../models/upload/order.model");
const Company = require("../../models/company.model");
const CodSettlement = require("../../models/codSettlement.model");

const INELIGIBLE_SHIPPING_STATUSES = ["Cancelled", "RTO", "Returned"];

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

const syncDeliveredCodSettlements = async ({ companyID } = {}) => {
  const shippingMatch = {
    shippingStatus: "Delivered",
    awbNumber: { $nin: ["", null] },
  };

  const shippings = await Shipping.find(shippingMatch)
    .select("orderId awbNumber courierName shippingStatus deliveredAt")
    .lean();

  if (!shippings.length) return { created: 0, updated: 0 };

  const orderIds = shippings.map((s) => s.orderId);
  const orderFilter = {
    _id: { $in: orderIds },
    paymentMethod: "COD",
  };
  if (companyID) orderFilter.companyID = companyID;

  const orders = await Order.find(orderFilter)
    .select("_id companyID externalOrderId invoiceValue paymentMethod")
    .lean();

  const companyIds = [...new Set(orders.map((o) => o.companyID).filter(Boolean))];
  const companies = await Company.find({ companyID: { $in: companyIds } })
    .select("companyID companyName")
    .lean();
  const companyNameMap = new Map(
    companies.map((c) => [c.companyID, c.companyName || ""])
  );

  const orderMap = new Map(orders.map((o) => [String(o._id), o]));
  let created = 0;

  for (const ship of shippings) {
    const order = orderMap.get(String(ship.orderId));
    if (!order) continue;
    if (INELIGIBLE_SHIPPING_STATUSES.includes(ship.shippingStatus)) continue;

    const codAmount = roundMoney(order.invoiceValue);
    if (codAmount <= 0) continue;

    const companyName = companyNameMap.get(order.companyID) || "";

    const update = {
      $setOnInsert: {
        orderId: order._id,
        shippingId: ship._id,
        externalOrderId: order.externalOrderId || "",
        awbNumber: String(ship.awbNumber || "").trim(),
        companyID: order.companyID,
        companyName,
        courierName: ship.courierName || "",
        codAmount,
        shippingStatus: ship.shippingStatus,
        deliveredAt: ship.deliveredAt || null,
        courierSettlementStatus: "courier_pending",
        clientRemittanceStatus: "pending_remittance",
      },
      $set: {
        courierName: ship.courierName || "",
        shippingStatus: ship.shippingStatus,
        deliveredAt: ship.deliveredAt || null,
        codAmount,
        companyName,
        externalOrderId: order.externalOrderId || "",
        awbNumber: String(ship.awbNumber || "").trim(),
      },
    };

    const result = await CodSettlement.updateOne(
      { orderId: order._id },
      update,
      { upsert: true }
    );
    if (result.upsertedCount > 0) created += 1;
  }

  return { created, scanned: shippings.length };
};

const buildTabFilter = (tab) => {
  switch (tab) {
    case "courier_pending":
      return { courierSettlementStatus: "courier_pending" };
    case "ready_for_payout":
      return {
        courierSettlementStatus: "verified",
        clientRemittanceStatus: "ready_for_payout",
        lockedForPayout: false,
      };
    case "processing":
      return { clientRemittanceStatus: "processing" };
    case "remitted":
      return { clientRemittanceStatus: "remitted" };
    case "failed_disputed":
      return {
        $or: [
          { courierSettlementStatus: { $in: ["failed", "disputed"] } },
          { clientRemittanceStatus: "failed" },
        ],
      };
    default:
      return {};
  }
};

module.exports = {
  syncDeliveredCodSettlements,
  buildTabFilter,
  roundMoney,
};