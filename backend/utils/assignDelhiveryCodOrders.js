const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const Company = require("../models/company.model");
const { calculateOrderWalletCharge } = require("./orderWalletCharge");
const {
  debitForOrder,
  ensureWalletReadyForShipment,
  syncOrderWalletDebitFields,
} = require("./walletService");
const { manifestDelhiveryCodOrder } = require("../services/delhivery/manifestDelhiveryCodOrder");
const { cleanupLegacyDelhiveryStateForOrder } = require("../services/delhivery/delhiveryLegacyOrderCleanup");
const { formatDelhiveryUserError } = require("../services/delhivery/delhiveryUserFacingErrors");
const DelhiveryShipmentManifest = require("../models/delhiveryShipmentManifest.model");
const { buildDelhiveryPackagesFromOrder } = require("./delhiveryOrderShipmentPlan");
const {
  resolveOperatorDelhiveryPickupLocation,
} = require("./resolveOperatorDelhiveryPickupLocation");
const { resolveConfiguredOperatorCompanyID } = require("./operatorCompany");
const { assertUserCanAccessOrder } = require("./delhiveryShipmentHelpers");
const { resolveAssignmentFailureMessage } = require("./assignmentFailureMessage");

const assignDelhiveryCodOrders = async (
  {
    serviceType,
    orders = [],
    pickupDate,
    pickupTime = "11:00",
    notes = "",
    delhiveryPickupLocationId,
    shipmentType: shipmentTypeOverride,
    packagesByOrder = {},
  },
  user
) => {
  let operatorCompanyID;
  try {
    operatorCompanyID = resolveConfiguredOperatorCompanyID();
  } catch (configErr) {
    return {
      success: false,
      message: configErr.message,
      data: orders.map((o) => ({
        orderId: o.orderId,
        error: configErr.message,
      })),
      summary: { total: orders.length, success: 0, failed: orders.length },
    };
  }

  const pickupResolve = await resolveOperatorDelhiveryPickupLocation({
    pickupLocationId: delhiveryPickupLocationId,
    operatorCompanyID,
  });
  if (!pickupResolve.ok) {
    return {
      success: false,
      message: pickupResolve.message,
      data: orders.map((o) => ({
        orderId: o.orderId,
        error: pickupResolve.message,
      })),
      summary: { total: orders.length, success: 0, failed: orders.length },
    };
  }
  const manifestPickupLocationId = pickupResolve.location._id;

  const orderIds = orders.map((o) => o.orderId);
  const orderDocs = await Order.find({ _id: { $in: orderIds } }).lean();
  const orderMap = new Map(orderDocs.map((o) => [String(o._id), o]));

  const companyIds = [
    ...new Set(
      orderDocs
        .map((o) => String(o.companyID || "").trim().toUpperCase())
        .filter(Boolean)
    ),
  ];
  const companyDocs = await Company.find({ companyID: { $in: companyIds } })
    .select("companyID walletEnabled")
    .lean();
  const companyMap = new Map(companyDocs.map((c) => [c.companyID, c]));

  const existingShippings = await Shipping.find({
    orderId: { $in: orderIds },
  })
    .select("orderId awbNumber delhiveryManifestStatus")
    .lean();
  const shippingMap = new Map(
    existingShippings.map((s) => [String(s.orderId), s])
  );

  const updatedOrders = [];

  for (const item of orders) {
    const existingShipping = shippingMap.get(String(item.orderId));
    if (existingShipping?.awbNumber) {
      updatedOrders.push({
        orderId: item.orderId,
        error: "AWB already assigned",
      });
      continue;
    }

    const order = orderMap.get(String(item.orderId));
    const access = assertUserCanAccessOrder(order, user);
    if (!access.ok) {
      updatedOrders.push({
        orderId: item.orderId,
        error: access.message,
      });
      continue;
    }

    const serviceabilityPincode = String(order.destinationPincode || "").trim();
    const company = companyMap.get(String(order.companyID || "").trim().toUpperCase());
    const service = serviceType?.toLowerCase();

    let walletChargeForOrder = null;

    if (company?.walletEnabled && !order.walletDeductedAt) {
      const chargeResult = await calculateOrderWalletCharge(order, service);
      if (!chargeResult.success) {
        updatedOrders.push({
          orderId: order._id,
          orderNumber: order.externalOrderId,
          consigneeName: order.consigneeName,
          destinationPincode: serviceabilityPincode,
          error: chargeResult.message || "Unable to calculate wallet charge",
        });
        continue;
      }

      const walletReady = await ensureWalletReadyForShipment(
        order.companyID,
        chargeResult.amount
      );
      if (!walletReady.ok) {
        updatedOrders.push({
          orderId: order._id,
          orderNumber: order.externalOrderId,
          consigneeName: order.consigneeName,
          destinationPincode: serviceabilityPincode,
          error: walletReady.message,
        });
        continue;
      }
      walletChargeForOrder = chargeResult;
    }

    const fromOrderPlan = buildDelhiveryPackagesFromOrder(order);
    const shipmentType =
      String(shipmentTypeOverride || fromOrderPlan.shipmentType || "SPS").toUpperCase();
    const packages =
      packagesByOrder[String(order._id)] ||
      item.packages ||
      fromOrderPlan.packages;

    await cleanupLegacyDelhiveryStateForOrder(order._id);

    const manifestResult = await manifestDelhiveryCodOrder({
      orderId: order._id,
      user,
      serviceType: service,
      pickupDate,
      pickupTime,
      pickupLocationId: manifestPickupLocationId,
      notes,
      shipmentType,
      packages,
    });

    if (!manifestResult.success) {
      const manifestDoc = await DelhiveryShipmentManifest.findOne({
        orderId: order._id,
      }).lean();
      const userError = formatDelhiveryUserError(
        manifestDoc || { lastError: manifestResult.error },
        manifestResult.error
      );

      updatedOrders.push({
        orderId: order._id,
        orderNumber: order.externalOrderId,
        mongoOrderId: order._id,
        consigneeName: order.consigneeName,
        destinationPincode: serviceabilityPincode,
        error: userError,
        inProgress: manifestResult.inProgress,
      });
      continue;
    }

    if (walletChargeForOrder) {
      const debitResult = await debitForOrder({
        companyID: order.companyID,
        orderId: order._id,
        amount: walletChargeForOrder.amount,
        description: `Shipment charge for order ${order.externalOrderId} (${service})`,
        createdBy: user?.id || null,
        meta: {
          service,
          zone: walletChargeForOrder.zone,
          externalOrderId: order.externalOrderId,
          chargeableWeight: walletChargeForOrder.chargeableWeight,
          baseAmount: walletChargeForOrder.baseAmount,
          gstAmount: walletChargeForOrder.gstAmount,
          gstPercent: walletChargeForOrder.gstPercent,
          displayDescription: "Shipment Manifested",
          courier: "Delhivery",
          awbNumber: manifestResult.awbNumber,
        },
      });

      if (!debitResult.success) {
        updatedOrders.push({
          orderId: order._id,
          orderNumber: order.externalOrderId,
          consigneeName: order.consigneeName,
          destinationPincode: serviceabilityPincode,
          awbNumber: manifestResult.awbNumber,
          error:
            debitResult.message ||
            "Shipment created on Delhivery but wallet debit failed. Contact support.",
        });
        continue;
      }

      await syncOrderWalletDebitFields({
        order,
        chargeAmount: walletChargeForOrder.amount,
        transaction: debitResult.transaction,
      });
    }

    updatedOrders.push({
      orderId: order.externalOrderId,
      mongoOrderId: order._id,
      consigneeName: order.consigneeName,
      destinationPincode: serviceabilityPincode,
      awbNumber: manifestResult.awbNumber,
      childAwbs: manifestResult.childAwbs || [],
      courier: "Delhivery",
      serviceType: service,
      shipmentType: manifestResult.shipmentType,
      delhiveryPickupFacility: manifestResult.pickupFacilityName,
      delhiveryManifestStatus: "success",
    });
  }

  const successCount = updatedOrders.filter((o) => o.awbNumber && !o.error).length;
  const failedCount = updatedOrders.filter((o) => o.error).length;

  return {
    success: successCount > 0,
    message:
      successCount > 0
        ? "Delhivery COD shipment assignment completed"
        : resolveAssignmentFailureMessage(
            updatedOrders,
            "No COD orders could be manifested with Delhivery."
          ),
    data: updatedOrders,
    summary: {
      total: updatedOrders.length,
      success: successCount,
      failed: failedCount,
    },
  };
};

module.exports = {
  assignDelhiveryCodOrders,
};