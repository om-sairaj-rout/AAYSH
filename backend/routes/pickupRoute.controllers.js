const express = require("express");
const pickupRouter = express.Router();

const {
  checkAuth,
  checkPermission,
} = require("../middlewares/auth.middleware");

const getUserPickups = require("../controllers/pickupControllers/getAllUserPickupOrders.controllers");
const UserPickupsReschedule = require("../controllers/pickupControllers/userPickupReschedule.controllers");
const UserPickupCancel = require("../controllers/pickupControllers/userCancelPickup.controllers");
const getAdminPickups = require("../controllers/pickupControllers/getAllAdminPickupOrders.controllers");
const UserPickupsComplete = require("../controllers/pickupControllers/adminCompletePickup.controllers");
const UserPickupFailed = require("../controllers/pickupControllers/adminFailPickup.controllers");
const UserPickupsRescheduleExternal = require("../controllers/pickupControllers/userPickupRescheduleExternal.controllers");
const UserPickupCancelExternal = require("../controllers/pickupControllers/userCancelPickupExternal.controllers");

pickupRouter.get(
  "/user/pickups",
  checkAuth,
  checkPermission("pickupManagement", "read"),
  getUserPickups
);

pickupRouter.get(
  "/admin/pickups",
  checkAuth,
  checkPermission("pickupManagement", "read"),
  getAdminPickups
);

pickupRouter.put(
  "/user/pickups/reschedule",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupsReschedule
);

pickupRouter.put(
  "/external/user/pickups/reschedule",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupsRescheduleExternal
);

pickupRouter.put(
  "/admin/pickups/complete",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupsComplete
);

pickupRouter.put(
  "/user/pickups/cancel",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupCancel
);

pickupRouter.put(
  "/external/user/pickups/cancel",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupCancelExternal
);

pickupRouter.put(
  "/admin/pickups/fail",
  checkAuth,
  checkPermission("pickupManagement", "write"),
  UserPickupFailed
);

module.exports = pickupRouter;
