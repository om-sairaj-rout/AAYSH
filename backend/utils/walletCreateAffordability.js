const { round2, assertWalletCanAfford } = require("./walletService");
const { calculateOrderWalletCharge } = require("./orderWalletCharge");

const assertWalletAffordableForNewOrder = async (companyID, requiredAmount) =>
  assertWalletCanAfford(companyID, requiredAmount);

const estimateWalletChargeForNewOrder = async (orderPreview, serviceType) =>
  calculateOrderWalletCharge(orderPreview, serviceType);

const assertWalletAffordableForNewOrdersTotal = async ({
  companyID,
  orderPreviews,
  serviceType = "surface",
}) => {
  let totalRequired = 0;
  for (let index = 0; index < orderPreviews.length; index += 1) {
    const preview = orderPreviews[index];
    const chargeResult = await estimateWalletChargeForNewOrder(preview, serviceType);
    if (!chargeResult.success) {
      const rowNumber = preview._walletRowNumber || index + 1;
      return {
        ok: false,
        message: `Row ${rowNumber}: ${
          chargeResult.message || "Unable to calculate shipment charge for wallet check."
        }`,
        rowNumber,
      };
    }
    totalRequired = round2(totalRequired + chargeResult.amount);
  }

  return assertWalletAffordableForNewOrder(companyID, totalRequired);
};

module.exports = {
  assertWalletAffordableForNewOrder,
  estimateWalletChargeForNewOrder,
  assertWalletAffordableForNewOrdersTotal,
};