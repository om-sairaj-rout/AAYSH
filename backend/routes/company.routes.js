const express = require("express");
const companyRouter = express.Router();
const {
  checkAuth,
  checkPermission,
  checkAnyPermission,
  requireUnrestrictedAdmin,
} = require("../middlewares/auth.middleware");
const getCompanies = require("../controllers/companyControllers/getCompanies.controllers");
const getCompanyDetail = require("../controllers/companyControllers/getCompanyDetail.controllers");
const registerCompanyUser = require("../controllers/companyControllers/registerCompanyUser.controllers");
const updateCompanyUser = require("../controllers/companyControllers/updateCompanyUser.controllers");
const deleteCompanyUser = require("../controllers/companyControllers/deleteCompanyUser.controllers");
const deleteCompany = require("../controllers/companyControllers/deleteCompany.controllers");

companyRouter.get(
  "/companies",
  checkAuth,
  checkPermission("registrationOverview", "read"),
  getCompanies
);
companyRouter.get(
  "/companies/:companyID",
  checkAuth,
  checkAnyPermission(["teamManagement", "registrationOverview"], "read"),
  getCompanyDetail
);
companyRouter.post(
  "/companies/:companyID/users",
  checkAuth,
  checkPermission("teamManagement", "write"),
  registerCompanyUser
);
companyRouter.put(
  "/companies/:companyID/users/:userId",
  checkAuth,
  checkPermission("teamManagement", "write"),
  updateCompanyUser
);
companyRouter.delete(
  "/companies/:companyID",
  checkAuth,
  requireUnrestrictedAdmin,
  deleteCompany
);
companyRouter.delete(
  "/companies/:companyID/users/:userId",
  checkAuth,
  checkPermission("teamManagement", "write"),
  deleteCompanyUser
);

module.exports = companyRouter;
