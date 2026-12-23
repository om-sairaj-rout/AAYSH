const REVERSE_PICKUP_REQUEST_STATUSES = new Set([
  "pending",
  "approved",
  "rejected",
  "awb_assigned",
  "pickup_scheduled",
  "picked_up",
  "in_transit",
  "delivered",
  "failed",
]);

const REVERSE_PICKUP_SHIPPING_STATUSES = new Set([
  "Pending",
  "Booked",
  "Shipped",
  "In Transit",
  "Out For Delivery",
  "Delivered",
  "Cancelled",
  "RTO",
  "Returned",
  "Exchange",
  "Delayed",
  "Undelivered",
]);

const REVERSE_PICKUP_PICKUP_STATUSES = new Set([
  "Pending",
  "Scheduled",
  "Failed",
  "Completed",
  "Cancelled",
]);

const applyReversePickupListStatusFilter = (filter, rawStatus) => {
  const status = String(rawStatus || "").trim();
  if (!status || status === "ALL") return;

  if (status.startsWith("ship:")) {
    const shipStatus = status.slice(5).trim();
    if (REVERSE_PICKUP_SHIPPING_STATUSES.has(shipStatus)) {
      filter.syncedShippingStatus = shipStatus;
    }
    return;
  }

  if (status.startsWith("pickup:")) {
    const pickupStatus = status.slice(7).trim();
    if (REVERSE_PICKUP_PICKUP_STATUSES.has(pickupStatus)) {
      filter.syncedPickupStatus = pickupStatus;
    }
    return;
  }

  if (REVERSE_PICKUP_REQUEST_STATUSES.has(status)) {
    filter.status = status;
    return;
  }

  if (REVERSE_PICKUP_SHIPPING_STATUSES.has(status)) {
    filter.syncedShippingStatus = status;
  }
};

module.exports = {
  REVERSE_PICKUP_REQUEST_STATUSES,
  REVERSE_PICKUP_SHIPPING_STATUSES,
  REVERSE_PICKUP_PICKUP_STATUSES,
  applyReversePickupListStatusFilter,
};