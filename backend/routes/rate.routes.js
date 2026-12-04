const express = require("express");
const rateRouter = express.Router();
const { checkAuth, checkPermission } = require("../middlewares/auth.middleware");
const {
  getRateStructure,
  getAllRateStructures,
} = require("../controllers/rateControllers/getRateStructure.controller");
const updateRateStructure = require("../controllers/rateControllers/updateRateStructure.controller");
const calculateRateController = require("../controllers/rateControllers/calculateRate.controller");
const lookupPincodeZone = require("../controllers/rateControllers/lookupPincodeZone.controller");
const {
  getCompanyRateProfileController,
  updateCompanyRateProfileController,
} = require("../controllers/rateControllers/companyRateProfile.controller");
const {
  getCompanyRateStructureController,
  updateCompanyRateStructureController,
} = require("../controllers/rateControllers/companyRateStructure.controller");

rateRouter.post(
  "/rates/calculate",
  checkAuth,
  checkPermission("rateCalculator", "read"),
  calculateRateController
);

rateRouter.get(
  "/rates/pincode/:pincode",
  checkAuth,
  checkPermission("rateCalculator", "read"),
  lookupPincodeZone
);

rateRouter.get(
  "/rates",
  checkAuth,
  checkPermission("rateCalculator", "read"),
  getAllRateStructures
);

rateRouter.get(
  "/rates/company/:companyID/profile",
  checkAuth,
  checkPermission("rateManagement", "read"),
  getCompanyRateProfileController
);

rateRouter.put(
  "/rates/company/:companyID/profile",
  checkAuth,
  checkPermission("rateManagement", "write"),
  updateCompanyRateProfileController
);

rateRouter.get(
  "/rates/company/:companyID/:service",
  checkAuth,
  checkPermission("rateManagement", "read"),
  getCompanyRateStructureController
);

rateRouter.put(
  "/rates/company/:companyID/:service",
  checkAuth,
  checkPermission("rateManagement", "write"),
  updateCompanyRateStructureController
);

rateRouter.get(
  "/rates/:service",
  checkAuth,
  checkPermission("rateCalculator", "read"),
  getRateStructure
);

rateRouter.put(
  "/rates/:service",
  checkAuth,
  checkPermission("rateManagement", "write"),
  updateRateStructure
);

module.exports = rateRouter;
