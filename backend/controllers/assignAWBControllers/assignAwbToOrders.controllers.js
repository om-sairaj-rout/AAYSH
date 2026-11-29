const {
  assignOrdersWithCourierRouting,
} = require("../../utils/assignOrdersWithCourierRouting");

const mongoose = require("mongoose");
const Courier = require("../../models/awb/courier.model");

const assignAwbToOrders = async (req, res) => {
  try {
    const {
      serviceType,
      orders,
      pickupDate,
      pickupLocation,
      pickupTime,
      notes,
      delhiveryPickupLocationId,
      shipmentType,
      packagesByOrder,
      mpsPackages,
      manualCourierId,
      manual_courier_id,
    } = req.body;

    const isAdmin = req.user?.role === "admin";
  const manualCourierRaw = manualCourierId || manual_courier_id || null;

    if (manualCourierRaw && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: "Manual courier selection is available to admins only",
      });
    }

    let resolvedManualCourierId = null;
    if (manualCourierRaw) {
      if (!mongoose.Types.ObjectId.isValid(manualCourierRaw)) {
        return res.status(400).json({
          success: false,
          message: "Invalid courier selection",
        });
      }
      const courierDoc = await Courier.findById(manualCourierRaw)
        .select("_id")
        .lean();
      if (!courierDoc) {
        return res.status(400).json({
          success: false,
          message: "Selected courier was not found",
        });
      }
      resolvedManualCourierId = courierDoc._id;
    }

    const result = await assignOrdersWithCourierRouting(
      {
        serviceType,
        orders,
        pickupDate,
        pickupLocation,
        pickupTime,
        notes,
        delhiveryPickupLocationId,
        shipmentType,
        packagesByOrder,
        mpsPackages,
        manualCourierId: resolvedManualCourierId,
      },
      req.user
    );

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.message,
        data: result.data,
        summary: result.summary,
      });
    }

    return res.status(200).json({
      success: true,
      message: result.message,
      summary: result.summary,
      data: result.data,
    });
  } catch (err) {
    console.error(err);

    return res.status(500).json({
      success: false,
      message: "Server error during AWB assignment",
    });
  }
};

module.exports = assignAwbToOrders;
