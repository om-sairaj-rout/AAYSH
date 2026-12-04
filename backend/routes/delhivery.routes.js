const express = require("express");
const { checkAuth, checkPermission } = require("../middlewares/auth.middleware");
const delhiveryCodPrecheck = require("../controllers/delhiveryControllers/delhiveryCodPrecheck.controllers");
const delhiveryHeavyServiceability = require("../controllers/delhiveryControllers/delhiveryHeavyServiceability.controllers");
const {
  getDelhiveryAwbPoolStatus,
  listDelhiveryAwbsController,
  bulkFetchDelhiveryAwbs,
  singleFetchDelhiveryAwb,
  triggerAutoReplenishNow,
} = require("../controllers/delhiveryControllers/delhiveryAwbPool.controllers");
const {
  listDelhiveryPickupLocations,
  createDelhiveryPickupLocation,
  updateDelhiveryPickupLocation,
} = require("../controllers/delhiveryControllers/delhiveryPickupLocation.controllers");
const {
  getDelhiveryShipmentEditEligibility,
  editDelhiveryShipmentController,
  listIncompleteDelhiveryEdits,
} = require("../controllers/delhiveryControllers/delhiveryEditShipment.controllers");
const {
  getDelhiveryShipmentCancelEligibility,
  cancelDelhiveryShipmentController,
  listIncompleteDelhiveryCancellations,
} = require("../controllers/delhiveryControllers/delhiveryCancelShipment.controllers");
const {
  getDelhiveryShipmentDocumentOptions,
  downloadDelhiveryShipmentDocument,
} = require("../controllers/delhiveryControllers/delhiveryDocument.controllers");
const {
  getDelhiveryNdrEligibilityController,
  submitDelhiveryNdrController,
  getDelhiveryUplStatusController,
  listDelhiveryNdrHistoryController,
} = require("../controllers/delhiveryControllers/delhiveryNdr.controllers");

const { DELHIVERY_SHIP_FLOW_VERSION } = require("../services/delhivery/delhiveryShipFlowVersion");
const {
  summarizeDelhiveryHealth,
} = require("../services/delhivery/delhiverySystemRepair");

const router = express.Router();

router.get("/delhivery/ship-flow-health", checkAuth, async (req, res) => {
  try {
    const health = await summarizeDelhiveryHealth();
    return res.json({
      success: true,
      shipFlowVersion: DELHIVERY_SHIP_FLOW_VERSION,
      health,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message || "Health check failed",
    });
  }
});

router.get(
  "/delhivery/cod-precheck",
  checkAuth,
  delhiveryCodPrecheck
);

router.post(
  "/delhivery/cod-precheck",
  checkAuth,
  delhiveryCodPrecheck
);

router.get(
  "/delhivery/heavy-pincode-serviceability",
  checkAuth,
  delhiveryHeavyServiceability
);

router.post(
  "/delhivery/heavy-pincode-serviceability",
  checkAuth,
  delhiveryHeavyServiceability
);

router.get(
  "/delhivery/awb-pool/status",
  checkAuth,
  checkPermission("delhiveryAwbPool", "read"),
  getDelhiveryAwbPoolStatus
);

router.get(
  "/delhivery/awb-pool/awbs",
  checkAuth,
  checkPermission("delhiveryAwbPool", "read"),
  listDelhiveryAwbsController
);

router.post(
  "/delhivery/awb-pool/fetch-bulk",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  bulkFetchDelhiveryAwbs
);

router.post(
  "/delhivery/awb-pool/fetch-single",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  singleFetchDelhiveryAwb
);

router.post(
  "/delhivery/awb-pool/replenish-now",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  triggerAutoReplenishNow
);

router.get(
  "/delhivery/pickup-locations",
  checkAuth,
  checkPermission("allOrders", "read"),
  listDelhiveryPickupLocations
);

router.post(
  "/delhivery/pickup-locations",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  createDelhiveryPickupLocation
);

router.patch(
  "/delhivery/pickup-locations/:id",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  updateDelhiveryPickupLocation
);

router.get(
  "/delhivery/shipments/:orderId/edit-eligibility",
  checkAuth,
  checkPermission("allOrders", "write"),
  getDelhiveryShipmentEditEligibility
);

router.post(
  "/delhivery/shipments/:orderId/edit",
  checkAuth,
  checkPermission("allOrders", "write"),
  editDelhiveryShipmentController
);

router.get(
  "/delhivery/edit-operations/incomplete",
  checkAuth,
  checkPermission("allOrders", "read"),
  listIncompleteDelhiveryEdits
);

router.get(
  "/delhivery/shipments/:orderId/cancel-eligibility",
  checkAuth,
  checkPermission("allOrders", "write"),
  getDelhiveryShipmentCancelEligibility
);

router.post(
  "/delhivery/shipments/:orderId/cancel",
  checkAuth,
  checkPermission("allOrders", "write"),
  cancelDelhiveryShipmentController
);

router.get(
  "/delhivery/cancel-operations/incomplete",
  checkAuth,
  checkPermission("delhiveryAwbPool", "read"),
  listIncompleteDelhiveryCancellations
);

router.get(
  "/delhivery/shipments/:orderId/documents/options",
  checkAuth,
  checkPermission("allOrders", "read"),
  getDelhiveryShipmentDocumentOptions
);

router.get(
  "/delhivery/shipments/:orderId/documents",
  checkAuth,
  checkPermission("allOrders", "read"),
  downloadDelhiveryShipmentDocument
);

router.get(
  "/delhivery/shipments/:orderId/ndr-eligibility",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  getDelhiveryNdrEligibilityController
);

router.post(
  "/delhivery/shipments/:orderId/ndr",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  submitDelhiveryNdrController
);

router.get(
  "/delhivery/shipments/:orderId/ndr/history",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  listDelhiveryNdrHistoryController
);

router.get(
  "/delhivery/ndr/:uplId/status",
  checkAuth,
  checkPermission("delhiveryAwbPool", "write"),
  getDelhiveryUplStatusController
);

module.exports = router;
