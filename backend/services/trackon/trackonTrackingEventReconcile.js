const Tracking = require("../../models/upload/tracking.model");
const { buildTrackonEventSyncKey } = require("./trackonTrackParse");

const formatTrackonEventRemarks = (ev) =>
  String(
    ev?.remarks ||
      [ev?.trackingCode, ev?.currentStatus].filter(Boolean).join(" ")
  ).trim();

const unknownTrackonPlaceholderRemarks = (trackingCode, innerRemarks) => {
  const code = String(trackingCode || "?").trim().toUpperCase();
  return `[${code}] ${String(innerRemarks || "").trim()}`;
};

const parseUnknownTrackonPlaceholder = (remarks) => {
  const match = String(remarks || "")
    .trim()
    .match(/^\[([A-Z0-9]+)\]\s*(.*)$/i);
  if (!match) return null;
  return {
    trackingCode: match[1].toUpperCase(),
    innerRemarks: String(match[2] || "").trim(),
  };
};

const eventTimeMs = (value) => {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

const locationsMatch = (a, b) =>
  String(a || "")
    .trim()
    .toLowerCase() ===
  String(b || "")
    .trim()
    .toLowerCase();

/**
 * Pure reconciliation plan for one Trackon courier scan (testable without DB).
 */
const planTrackonEventReconciliation = (existingRows, identity) => {
  const {
    trackingCode,
    eventTime,
    location,
    correctStatus,
    correctRemarks,
  } = identity;
  const code = String(trackingCode || "").trim().toUpperCase();
  const targetMs = eventTimeMs(eventTime);
  const normalizedRemarks = String(correctRemarks || "").trim();

  const sameScan = (row) =>
    eventTimeMs(row.eventTime) === targetMs &&
    locationsMatch(row.location, location);

  const matching = (existingRows || []).filter(sameScan);
  const updateIds = [];
  const deleteIds = [];

  const placeholders = matching.filter((row) => {
    const parsed = parseUnknownTrackonPlaceholder(row.remarks);
    return parsed && parsed.trackingCode === code;
  });

  const canonical = matching.filter(
    (row) =>
      row.status === correctStatus &&
      String(row.remarks || "").trim() === normalizedRemarks
  );

  let keeperId = null;

  if (placeholders.length) {
    const sortedPlaceholders = [...placeholders].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    keeperId = String(sortedPlaceholders[0]._id);
    updateIds.push(keeperId);
    sortedPlaceholders.slice(1).forEach((row) => deleteIds.push(String(row._id)));
    canonical.forEach((row) => {
      if (String(row._id) !== keeperId) {
        deleteIds.push(String(row._id));
      }
    });
  } else if (canonical.length) {
    const sortedCanonical = [...canonical].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    keeperId = String(sortedCanonical[0]._id);
    sortedCanonical.slice(1).forEach((row) => deleteIds.push(String(row._id)));
  }

  for (const row of matching) {
    const id = String(row._id);
    if (id === keeperId || deleteIds.includes(id) || updateIds.includes(id)) {
      continue;
    }
    if (
      row.status !== correctStatus &&
      String(row.remarks || "").trim() === normalizedRemarks
    ) {
      updateIds.push(id);
      if (!keeperId) keeperId = id;
    }
  }

  const skipCreate =
    Boolean(keeperId) || updateIds.length > 0 || canonical.length > 0;

  return {
    updateIds: [...new Set(updateIds)],
    deleteIds: [...new Set(deleteIds)],
    skipCreate,
  };
};

const buildTrackonCourierEventIdentity = (ev, awb) => ({
  syncKey: buildTrackonEventSyncKey({
    awb,
    trackingCode: ev.trackingCode,
    eventAt: ev.eventAt || null,
    currentStatus: ev.currentStatus,
    city: ev.city,
    remarks: ev.remarks,
  }),
  trackingCode: ev.trackingCode,
  eventTime: ev.eventAt || null,
  location: String(ev.city || "").trim(),
});

const reconcileTrackonCourierEventTracking = async ({
  shippingId,
  trackingCode,
  eventTime,
  location,
  correctStatus,
  correctRemarks,
}) => {
  if (!shippingId || !eventTime) {
    return { updated: 0, removed: 0, skipCreate: false };
  }

  const eventDate = new Date(eventTimeMs(eventTime));
  const existingRows = await Tracking.find({
    shippingId,
    eventTime: eventDate,
  }).lean();

  const plan = planTrackonEventReconciliation(existingRows, {
    trackingCode,
    eventTime: eventDate,
    location,
    correctStatus,
    correctRemarks,
  });

  const trimmedRemarks = String(correctRemarks || "").trim();
  const trimmedLocation = String(location || "").trim();

  for (const id of plan.updateIds) {
    await Tracking.updateOne(
      { _id: id },
      {
        $set: {
          status: correctStatus,
          remarks: trimmedRemarks,
          location: trimmedLocation,
          eventTime: eventDate,
        },
      }
    );
  }

  if (plan.deleteIds.length) {
    await Tracking.deleteMany({ _id: { $in: plan.deleteIds } });
  }

  return {
    updated: plan.updateIds.length,
    removed: plan.deleteIds.length,
    skipCreate: plan.skipCreate,
  };
};

const hasTrackonEventTrackingRow = async ({
  shippingId,
  trackingCode,
  eventTime,
  location,
  status,
  remarks,
}) => {
  if (!shippingId || !eventTime) return false;
  const eventDate = new Date(eventTimeMs(eventTime));
  const rows = await Tracking.find({
    shippingId,
    eventTime: eventDate,
  }).lean();

  return planTrackonEventReconciliation(rows, {
    trackingCode,
    eventTime: eventDate,
    location,
    correctStatus: status,
    correctRemarks: remarks,
  }).skipCreate;
};

module.exports = {
  formatTrackonEventRemarks,
  unknownTrackonPlaceholderRemarks,
  parseUnknownTrackonPlaceholder,
  planTrackonEventReconciliation,
  buildTrackonCourierEventIdentity,
  reconcileTrackonCourierEventTracking,
  hasTrackonEventTrackingRow,
};