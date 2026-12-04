const express = require('express');

const uploadRouter = express.Router();

const UploadController = require('../controllers/uploadControllers/uploadFile.controllers.js');

const getUploadHistoryController = require('../controllers/uploadControllers/getUploadHistory.controllers.js');

const deleteFileController = require('../controllers/uploadControllers/deleteFile.controllers.js');

const downloadUserOrdersExcelController = require('../controllers/uploadControllers/downloadUserOrdersExcel.js');
const downloadCompanyOrdersExcelController = require('../controllers/uploadControllers/downloadCompanyOrdersExcel.js');
const getStatusUpdateCompaniesController = require('../controllers/uploadControllers/getStatusUpdateCompanies.controllers.js');

const uploadAndUpdateStatusExcelController = require('../controllers/uploadControllers/uploadAndUpdateStatusExcel.controllers.js');

const upload = require('../middlewares/upload.middleware.js');

const { checkAuth, checkPermission } = require('../middlewares/auth.middleware.js');

uploadRouter.post(
    '/external/upload',
    checkAuth,
    checkPermission("uploadReport", "write"),
    upload.single("file"),
    UploadController
);

uploadRouter.get(
    '/upload/history',
    checkAuth,
    checkPermission("uploadReport", "read"),
    getUploadHistoryController
);

uploadRouter.delete(
    '/upload/history/:id',
    checkAuth,
    checkPermission("uploadReport", "write"),
    deleteFileController
);

uploadRouter.get(
  "/status-update/companies",
  checkAuth,
  checkPermission("uploadReport", "read"),
  getStatusUpdateCompaniesController
);

uploadRouter.get(
  "/download-company-orders/:companyID",
  checkAuth,
  checkPermission("uploadReport", "read"),
  downloadCompanyOrdersExcelController
);

uploadRouter.get(
  "/download-user-orders/:userId",
  checkAuth,
  checkPermission("uploadReport", "read"),
  downloadUserOrdersExcelController
);

uploadRouter.post(
  "/upload-status-excel/:companyID",
  checkAuth,
  checkPermission("uploadReport", "write"),
  upload.single("file"),
  uploadAndUpdateStatusExcelController
);

module.exports = uploadRouter;
