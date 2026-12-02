const isTrackonCourierName = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .includes("trackon");

/**
 * Prepaid (and reverse-pickup) automatic assignment uses Trackon AWB pool only.
 * Admin manual courier override skips this filter.
 */
const filterCouriersForPrepaidAssignment = (
  order,
  availableCouriers,
  { forcedCourierId = null, service = "surface" } = {}
) => {
  if (forcedCourierId) {
    return { couriers: availableCouriers, error: null };
  }

  if (order?.isReversePickup) {
    return { couriers: availableCouriers, error: null };
  }

  const payment = String(order?.paymentMethod || "").toUpperCase();
  if (payment === "COD" && !order?.isReversePickup) {
    return {
      couriers: [],
      error:
        "COD orders are manifested through Delhivery and cannot use Trackon AWB assignment.",
    };
  }

  const trackonCouriers = (availableCouriers || []).filter((c) =>
    isTrackonCourierName(c.courierName)
  );

  if (!trackonCouriers.length) {
    return {
      couriers: [],
      error: `TRACKON is not serviceable for this destination pincode and ${service} service type`,
    };
  }

  return { couriers: trackonCouriers, error: null };
};

module.exports = {
  isTrackonCourierName,
  filterCouriersForPrepaidAssignment,
};