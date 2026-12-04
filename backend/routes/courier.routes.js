const express = require("express");
const courierRouter = express.Router();

const upload =
  require("../middlewares/upload.middleware");

const {
  checkAuth,
  checkPermission,
} = require("../middlewares/auth.middleware");

const addCourier =
  require("../controllers/courierControllers/addCourier.controller");

const getCouriers =
  require("../controllers/courierControllers/getCouriers.controller");

const uploadAwbSheet =
  require("../controllers/courierControllers/uploadAwbSheet.controller");

const getCouriersExternal =
  require("../controllers/courierControllers/getCourierExternal.controller");

const uploadServiceabilitySheet =
  require("../controllers/courierControllers/uploadServiceability.controller");

const getCourierPriority =
  require("../controllers/courierControllers/getCourierPriority.controller");

const updateCourierPriority =
  require("../controllers/courierControllers/updateCourierPriority.controller");
const updateCourier =
  require("../controllers/courierControllers/updateCourier.controller");
const deleteCourier =
  require("../controllers/courierControllers/deleteCourier.controller");
const getCourierAwbs =
  require("../controllers/courierControllers/getCourierAwbs.controller");
const updateAwb =
  require("../controllers/courierControllers/updateAwb.controller");
const deleteAwb =
  require("../controllers/courierControllers/deleteAwb.controller");
const bulkDeleteAwbs =
  require("../controllers/courierControllers/bulkDeleteAwbs.controller");


courierRouter.post(
  "/courier/add",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  addCourier
);

courierRouter.get(
  "/courier/all",
  checkAuth,
  checkPermission("allOrders", "read"),
  getCouriers
);

courierRouter.get(
  "/external/courier/courierList",
  checkAuth,
  checkPermission("allOrders", "read"),
  getCouriersExternal
);

courierRouter.post(
  "/awb/upload",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  upload.single("awbSheet"),
  uploadAwbSheet
);

courierRouter.post(
  "/serviceability/upload",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  upload.single("serviceabilitySheet"),
  uploadServiceabilitySheet
);

courierRouter.get(
  "/priority/:service",
  checkAuth,
  checkPermission("courierPriorityManagement", "read"),
  getCourierPriority
);

courierRouter.put(
  "/priority/:service",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  updateCourierPriority
);

courierRouter.put(
  "/courier/:courierId",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  updateCourier
);

courierRouter.delete(
  "/courier/:courierId",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  deleteCourier
);

courierRouter.get(
  "/courier/:courierId/awbs",
  checkAuth,
  checkPermission("courierPriorityManagement", "read"),
  getCourierAwbs
);

courierRouter.put(
  "/awb/:awbId",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  updateAwb
);

courierRouter.delete(
  "/awb/:awbId",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  deleteAwb
);

courierRouter.post(
  "/awb/bulk-delete",
  checkAuth,
  checkPermission("courierPriorityManagement", "write"),
  bulkDeleteAwbs
);

module.exports = courierRouter;
