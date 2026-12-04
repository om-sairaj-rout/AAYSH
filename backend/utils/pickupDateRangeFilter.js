const { startOfDayIST, endOfDayIST } = require("./dateTime");

const applyPickupDateRangeToMatch = (match = {}, from, to) => {
  if (!from && !to) return { ...match };

  const next = { ...match };
  const bounds = {};
  if (from) bounds.$gte = startOfDayIST(from);
  if (to) bounds.$lte = endOfDayIST(to);

  if (next.pickupDate && typeof next.pickupDate === "object" && !Array.isArray(next.pickupDate)) {
    const merged = { ...next.pickupDate };
    if (bounds.$gte) {
      merged.$gte = merged.$gte
        ? new Date(Math.max(new Date(merged.$gte).getTime(), bounds.$gte.getTime()))
        : bounds.$gte;
    }
    if (bounds.$lte) {
      merged.$lte = merged.$lte
        ? new Date(Math.min(new Date(merged.$lte).getTime(), bounds.$lte.getTime()))
        : bounds.$lte;
    }
    next.pickupDate = merged;
  } else {
    next.pickupDate = bounds;
  }

  return next;
};

module.exports = { applyPickupDateRangeToMatch };