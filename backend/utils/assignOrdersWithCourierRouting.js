const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const Courier = require("../models/awb/courier.model");
const { assignAwbCore } = require("./assignAwbCore");
const { assignDelhiveryCodOrders } = require("./assignDelhiveryCodOrders");
const { isDelhiveryCourierName } = require("./courierRoutingHelpers");
const { resolveAssignmentFailureMessage } = require("./assignmentFailureMessage");

const splitOrdersByCourier = async (
  ordersPayload = [],
  { manualCourierId = null } = {}
) => {
  const orderIds = ordersPayload.map((o) => o.orderId).filter(Boolean);
  const orderDocs = await Order.find({ _id: { $in: orderIds } })
    .select("_id paymentMethod isReversePickup preferredCourierId")
    .lean();
  const orderMap = new Map(orderDocs.map((o) => [String(o._id), o]));

  const courierIds = new Set();
  if (manualCourierId && mongoose.Types.ObjectId.isValid(manualCourierId)) {
    courierIds.add(String(manualCourierId));
  }
  for (const item of ordersPayload) {
    if (item.courierId && mongoose.Types.ObjectId.isValid(item.courierId)) {
      courierIds.add(String(item.courierId));
    }
  }
  for (const order of orderDocs) {
    if (order.preferredCourierId) {
      courierIds.add(String(order.preferredCourierId));
    }
  }

  const courierDocs = courierIds.size
    ? await Courier.find({ _id: { $in: [...courierIds] } })
        .select("_id name")
        .lean()
    : [];
  const courierById = new Map(
    courierDocs.map((c) => [String(c._id), c])
  );

  const trackon = [];
  const delhiveryCod = [];

  for (const item of ordersPayload) {
    const order = orderMap.get(String(item.orderId));
    if (!order) {
      trackon.push(item);
      continue;
    }

    const forcedId =
      item.courierId ||
      order.preferredCourierId ||
      manualCourierId ||
      null;
    const forcedCourier = forcedId
      ? courierById.get(String(forcedId))
      : null;

    const payment = String(order.paymentMethod || "").toUpperCase();
    const autoDelhiveryCod = payment === "COD" && !order.isReversePickup;
    const manualDelhiveryCod =
      forcedCourier &&
      isDelhiveryCourierName(forcedCourier.name) &&
      payment === "COD" &&
      !order.isReversePickup;

    if (forcedCourier && !manualDelhiveryCod) {
      trackon.push({
        ...item,
        courierId: forcedCourier._id,
      });
      continue;
    }

    if (manualDelhiveryCod || (!forcedCourier && autoDelhiveryCod)) {
      delhiveryCod.push(item);
    } else {
      trackon.push({
        ...item,
        courierId: forcedCourier?._id || item.courierId,
      });
    }
  }

  return { trackon, delhiveryCod, manualCourierId };
};

const mergeAssignResults = (trackonResult, delhiveryResult) => {
  const data = [
    ...(trackonResult?.data || []),
    ...(delhiveryResult?.data || []),
  ];

  const summary = {
    total: data.length,
    success:
      (trackonResult?.summary?.success || 0) +
      (delhiveryResult?.summary?.success || 0),
    failed:
      (trackonResult?.summary?.failed || 0) +
      (delhiveryResult?.summary?.failed || 0),
  };

  const success = summary.success > 0;

  let message = "AWB assignment completed";
  if (summary.success > 0 && summary.failed > 0) {
    message = "Partial AWB assignment completed";
  } else if (!success) {
    const mergedFailures = [
      ...(trackonResult?.data || []),
      ...(delhiveryResult?.data || []),
    ];
    message = resolveAssignmentFailureMessage(
      mergedFailures,
      trackonResult?.message ||
        delhiveryResult?.message ||
        "No orders could be assigned."
    );
  }

  return {
    success,
    message,
    data,
    summary,
    routing: {
      trackon: trackonResult?.summary || null,
      delhivery: delhiveryResult?.summary || null,
    },
  };
};

const assignOrdersWithCourierRouting = async (
  {
    serviceType,
    orders = [],
    pickupDate,
    pickupLocation,
    pickupTime,
    notes,
    delhiveryPickupLocationId,
    shipmentType,
    packagesByOrder,
    mpsPackages,
    manualCourierId = null,
  },
  user
) => {
  const { trackon, delhiveryCod } = await splitOrdersByCourier(orders, {
    manualCourierId,
  });

  let trackonResult = null;
  if (trackon.length) {
    trackonResult = await assignAwbCore({
      serviceType,
      orders: trackon,
      pickupDate,
      pickupLocation,
      pickupTime,
      notes,
      manualCourierId,
    });
  }

  let delhiveryResult = null;
  if (delhiveryCod.length) {
    const packagesByOrderResolved = { ...(packagesByOrder || {}) };

    delhiveryResult = await assignDelhiveryCodOrders(
      {
        serviceType,
        orders: delhiveryCod.map((item) => ({
          ...item,
          packages:
            item.packages ||
            packagesByOrderResolved[String(item.orderId)] ||
            null,
        })),
        pickupDate,
        pickupTime,
        notes,
        delhiveryPickupLocationId,
        shipmentType,
        packagesByOrder: packagesByOrderResolved,
      },
      user
    );
  }

  if (!trackonResult && delhiveryResult) {
    return delhiveryResult;
  }
  if (trackonResult && !delhiveryResult) {
    return trackonResult;
  }

  return mergeAssignResults(trackonResult, delhiveryResult);
};

module.exports = {
  assignOrdersWithCourierRouting,
  splitOrdersByCourier,
  mergeAssignResults,
};
