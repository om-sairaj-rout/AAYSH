const mongoose = require("mongoose");
const DelhiveryAwb = require("../../models/delhiveryAwb.model");

const availableClaimFilter = {
  status: "available",
  $or: [{ assignedOrder: null }, { assignedOrder: { $exists: false } }],
};

const toOrderObjectId = (orderId) => {
  if (!orderId || !mongoose.isValidObjectId(orderId)) return null;
  return new mongoose.Types.ObjectId(orderId);
};

/**
 * Atomically claim one Delhivery AWB for CMU (stays `available` until booked).
 * Concurrency: only rows with no assignedOrder are claimable.
 */
const claimDelhiveryAwbForOrder = async (orderId) => {
  const orderObjectId = toOrderObjectId(orderId);
  if (!orderObjectId) {
    return { success: false, message: "Invalid orderId" };
  }

  const awb = await DelhiveryAwb.findOneAndUpdate(
    availableClaimFilter,
    { $set: { assignedOrder: orderObjectId } },
    { new: true, sort: { createdAt: 1 } }
  );

  if (!awb) {
    return {
      success: false,
      message: "No Delhivery AWB available in pool",
    };
  }

  return {
    success: true,
    awbNumber: awb.awbNumber,
    awbId: awb._id,
    status: awb.status,
    assignedOrder: awb.assignedOrder,
  };
};

const listClaimedAwbsForOrder = async (orderId, limit = 50) => {
  const orderObjectId = toOrderObjectId(orderId);
  if (!orderObjectId) return [];
  return DelhiveryAwb.find({
    assignedOrder: orderObjectId,
    status: "available",
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();
};

const claimDelhiveryAwbsForOrder = async (orderId, count) => {
  const needed = Math.max(1, Math.floor(Number(count) || 1));
  const orderObjectId = toOrderObjectId(orderId);
  if (!orderObjectId) {
    return { success: false, message: "Invalid orderId" };
  }

  const existing = await listClaimedAwbsForOrder(orderId, needed);
  const claimed = existing.map((row) => ({
    success: true,
    awbNumber: row.awbNumber,
    awbId: row._id,
    status: row.status,
    assignedOrder: row.assignedOrder,
  }));

  for (let i = claimed.length; i < needed; i += 1) {
    const row = await claimDelhiveryAwbForOrder(orderId);
    if (!row.success) {
      if (claimed.length === 0) {
        return {
          success: false,
          message: row.message || "Insufficient Delhivery AWBs in pool",
          reservedCount: 0,
        };
      }
      await releaseClaimedDelhiveryAwbs(claimed.map((r) => r.awbId));
      return {
        success: false,
        message: row.message || "Insufficient Delhivery AWBs in pool",
        reservedCount: claimed.length,
      };
    }
    claimed.push(row);
  }

  return {
    success: true,
    awbs: claimed,
    masterAwb: claimed[0].awbNumber,
    childAwbs: claimed.slice(1).map((r) => r.awbNumber),
  };
};

const releaseClaimedDelhiveryAwbs = async (awbIds = []) => {
  if (!awbIds.length) {
    return { released: 0, matched: 0 };
  }

  const objectIds = awbIds.map((id) =>
    mongoose.Types.ObjectId.isValid(id)
      ? new mongoose.Types.ObjectId(id)
      : id
  );

  const result = await DelhiveryAwb.updateMany(
    {
      _id: { $in: objectIds },
      status: "available",
      assignedOrder: { $ne: null },
    },
    { $unset: { assignedOrder: "" } }
  );

  return {
    released: result.modifiedCount || 0,
    matched: result.matchedCount || 0,
  };
};

const releaseClaimedDelhiveryAwbsForOrder = async (orderId) => {
  const orderObjectId = toOrderObjectId(orderId);
  if (!orderObjectId) {
    return { released: 0 };
  }

  const rows = await DelhiveryAwb.find({
    assignedOrder: orderObjectId,
    status: "available",
  })
    .select("_id")
    .lean();

  return releaseClaimedDelhiveryAwbs(rows.map((r) => r._id));
};

const markDelhiveryAwbsBooked = async (awbNumbers = [], orderId) => {
  if (!awbNumbers.length) return { updated: 0 };
  const orderObjectId = toOrderObjectId(orderId);

  const result = await DelhiveryAwb.updateMany(
    {
      awbNumber: { $in: awbNumbers },
      status: "available",
      ...(orderObjectId ? { assignedOrder: orderObjectId } : {}),
    },
    {
      $set: {
        status: "booked",
        ...(orderObjectId ? { assignedOrder: orderObjectId } : {}),
      },
    }
  );

  return { updated: result.modifiedCount || 0 };
};

const countUnclaimedAvailableDelhiveryAwbs = () =>
  DelhiveryAwb.countDocuments(availableClaimFilter);

module.exports = {
  availableClaimFilter,
  claimDelhiveryAwbForOrder,
  claimDelhiveryAwbsForOrder,
  releaseClaimedDelhiveryAwbs,
  releaseClaimedDelhiveryAwbsForOrder,
  markDelhiveryAwbsBooked,
  listClaimedAwbsForOrder,
  countUnclaimedAvailableDelhiveryAwbs,
};