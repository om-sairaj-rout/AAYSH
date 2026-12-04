const express = require("express");
const orderRouter = express.Router();

const {
  checkAuth,
  checkPermission,
  checkAnyPermission,
} = require("../middlewares/auth.middleware");

// Existing Controllers
const getOrdersByDate = require("../controllers/ordersControllers/getOrdersByDate.controllers");
const getOrdersController = require("../controllers/ordersControllers/getOrders.controllers");
const getAllOrdersController = require("../controllers/ordersControllers/getAllOrders.controllers");
const getSpecificOrderController = require("../controllers/ordersControllers/getSpecificOrder.controllers");
const getOrderByAwbController = require("../controllers/ordersControllers/getOrdersByAwb.controllers");
const getSecureOrderByAwbController = require("../controllers/ordersControllers/getSecureOrderByAwb.controllers");
const createOrderController = require("../controllers/ordersControllers/createOrders.controllers");
const getOrderDocumentUrlController = require("../controllers/ordersControllers/getOrderDocumentUrl.controllers");
const uploadOrderDocumentsController = require("../controllers/ordersControllers/uploadOrderDocuments.controllers");
const upload = require("../middlewares/upload.middleware");
const {
  getOrderIdSequencesController,
  getNextOrderIdController,
} = require("../controllers/ordersControllers/getNextOrderId.controllers");
const updatePickupLocation = require("../controllers/ordersControllers/updatePickupLoc.controllers");
const updateDeliveryLocation = require("../controllers/ordersControllers/updateDeliveryAddress.controllers");
const updateOrder = require("../controllers/ordersControllers/updateOrder.controllers");
const cancelOrder = require("../controllers/ordersControllers/cancelOrders.controllers");
const updateOrderWalletFields = require("../controllers/ordersControllers/updateOrderWalletFields.controllers");
const updateExternalOrderShipment = require("../controllers/ordersControllers/updateExternalOrderShipment.controllers");
const getOrdersByUserController = require("../controllers/orderUpdatesControllers/getOrdersByUser.controllers");
const getOrdersByCompanyController = require("../controllers/orderUpdatesControllers/getOrdersByCompany.controllers");
const searchOrderCustomers = require("../controllers/ordersControllers/searchOrderCustomers.controllers");

// ==========================
// Existing Routes
// ==========================
orderRouter.get(
  "/orders/filter",
  checkAuth,
  checkPermission("orderReport", "read"),
  getOrdersByDate
);

orderRouter.get(
  "/orders",
  checkAuth,
  checkPermission("allOrders", "read"),
  getOrdersController
);

orderRouter.get(
  "/external/orders",
  checkAuth,
  checkPermission("allOrders", "read"),
  getAllOrdersController
);

orderRouter.get(
  "/external/orders/order-id-sequences",
  checkAuth,
  checkPermission("allOrders", "read"),
  getOrderIdSequencesController
);

orderRouter.get(
  "/external/orders/next-order-id",
  checkAuth,
  checkPermission("allOrders", "write"),
  getNextOrderIdController
);

orderRouter.get(
  "/external/orders/customers/search",
  checkAuth,
  checkPermission("allOrders", "read"),
  searchOrderCustomers
);

orderRouter.get(
  "/external/orders/:orderId/documents/:documentIndex/url",
  checkAuth,
  checkPermission("allOrders", "read"),
  getOrderDocumentUrlController
);

orderRouter.post(
  "/external/orders/:orderId/documents",
  checkAuth,
  checkPermission("allOrders", "write"),
  upload.array("documents", 10),
  uploadOrderDocumentsController
);

orderRouter.get(
  "/external/orders/:orderId",
  checkAuth,
  checkPermission("allOrders", "read"),
  getSpecificOrderController
);

orderRouter.get(
  "/orders/awb/:awbNumber/secure",
  checkAuth,
  checkPermission("allOrders", "read"),
  getSecureOrderByAwbController
);

// Public — anyone with an AWB can track (homepage, /track/:awb); no POD or private fields
orderRouter.get(
  "/orders/awb/:awbNumber",
  getOrderByAwbController
);

orderRouter.get(
  "/public/orders/awb/:awbNumber",
  getOrderByAwbController
);

orderRouter.post(
  "/external/orders/create-order",
  checkAuth,
  checkPermission("allOrders", "write"),
  upload.array("documents", 50),
  createOrderController
);

orderRouter.patch(
  "/external/orders/update-pickup-location",
  checkAuth,
  checkPermission("allOrders", "write"),
  updatePickupLocation
);

orderRouter.post(
  "/external/orders/update-delivery-location",
  checkAuth,
  checkPermission("allOrders", "write"),
  updateDeliveryLocation
);

orderRouter.post(
  "/external/orders/update-order",
  checkAuth,
  checkAnyPermission(["allOrders", "orderUpdateManagement"], "write"),
  updateOrder
);

orderRouter.post(
  "/external/orders/cancel-order",
  checkAuth,
  checkPermission("allOrders", "write"),
  cancelOrder
);

orderRouter.post(
  "/external/orders/update-wallet-fields",
  checkAuth,
  checkPermission("allOrders", "write"),
  updateOrderWalletFields
);

orderRouter.post(
  "/external/orders/update-shipment-status",
  checkAuth,
  checkPermission("allOrders", "write"),
  updateExternalOrderShipment
);

orderRouter.get(
  "/users/:userId/orders",
  checkAuth,
  checkPermission("allOrders", "read"),
  getOrdersByUserController
);

orderRouter.get(
  "/companies/:companyID/orders",
  checkAuth,
  checkPermission("orderUpdateManagement", "read"),
  getOrdersByCompanyController
);

module.exports = orderRouter;