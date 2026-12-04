const express = require("express");
const walletRouter = express.Router();
const { checkAuth, checkPermission } = require("../middlewares/auth.middleware");
const {
  getWalletOverview,
  getWalletTransactions,
  getWalletTransactionFilterOptions,
  getWalletRecharges,
  initiateWalletRecharge,
  verifyWalletRecharge,
  cancelWalletRecharge,
  adminWalletAdjust,
  updateCompanyWalletSetting,
} = require("../controllers/walletControllers/wallet.controllers");

walletRouter.get(
  "/wallet",
  checkAuth,
  checkPermission("wallet", "read"),
  getWalletOverview
);

walletRouter.get(
  "/wallet/transactions",
  checkAuth,
  checkPermission("wallet", "read"),
  getWalletTransactions
);

walletRouter.get(
  "/wallet/transactions/filter-options",
  checkAuth,
  checkPermission("wallet", "read"),
  getWalletTransactionFilterOptions
);

walletRouter.get(
  "/wallet/recharges",
  checkAuth,
  checkPermission("wallet", "read"),
  getWalletRecharges
);

walletRouter.post(
  "/wallet/recharges",
  checkAuth,
  checkPermission("wallet", "write"),
  initiateWalletRecharge
);

walletRouter.post(
  "/wallet/recharges/verify",
  checkAuth,
  checkPermission("wallet", "write"),
  verifyWalletRecharge
);

walletRouter.post(
  "/wallet/recharges/cancel",
  checkAuth,
  checkPermission("wallet", "write"),
  cancelWalletRecharge
);

walletRouter.post(
  "/wallet/admin/adjust",
  checkAuth,
  checkPermission("wallet", "write"),
  adminWalletAdjust
);

walletRouter.patch(
  "/companies/:companyID/wallet-settings",
  checkAuth,
  checkPermission("wallet", "write"),
  updateCompanyWalletSetting
);

module.exports = walletRouter;
