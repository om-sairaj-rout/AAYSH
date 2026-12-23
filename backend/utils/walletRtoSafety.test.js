/**
 * RTO wallet duplicate-prevention regression tests.
 * Requires MONGODB_URI; uses isolated test company/shipping ids.
 */
require("dotenv").config();
const assert = require("assert");
const mongoose = require("mongoose");
const Wallet = require("../models/wallet.model");
const WalletTransaction = require("../models/walletTransaction.model");
const Shipping = require("../models/upload/shipping.model");
const Order = require("../models/upload/order.model");
const Company = require("../models/company.model");
const {
  RTO_REFERENCE_TYPE,
  applyRtoWalletChargeOnStatusTransition,
  applyAdminRtoWalletDebit,
} = require("./walletRtoCharge");
const { adminAdjustWallet } = require("./walletService");

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) {
    console.log("walletRtoSafety.test.js: skipped (MONGODB_URI not set)");
    return;
  }

  await mongoose.connect(mongoUri);
  await WalletTransaction.syncIndexes();

  const companyID = `RTO-SAFE-${Date.now()}`;
  const orderId = new mongoose.Types.ObjectId();
  const shippingId = new mongoose.Types.ObjectId();
  const uploadedBy = new mongoose.Types.ObjectId();
  const awbNumber = `RTOAWB${Date.now()}`;

  try {
    await Company.create({
      companyID,
      companyName: `RTO Safety Test Co ${Date.now()}`,
      walletEnabled: true,
    });
    await Wallet.create({
      companyID,
      balance: 500,
      totalCredit: 500,
      totalDebit: 0,
    });
    await Order.create({
      _id: orderId,
      companyID,
      externalOrderId: `ORD-${Date.now()}`,
      payment_method: "Prepaid",
      uploadedBy,
    });
    await Shipping.create({
      _id: shippingId,
      orderId,
      awbNumber,
      shipmentId: `SHIP-${Date.now()}`,
      shippingStatus: "RTO",
    });
    await WalletTransaction.create({
      companyID,
      type: "debit",
      amount: 120,
      balanceAfter: 380,
      category: "order_charge",
      description: "original ship debit",
      referenceType: "order",
      referenceId: orderId,
    });

    const auto1 = await applyRtoWalletChargeOnStatusTransition({
      shipping: { _id: shippingId, awbNumber },
      order: { _id: orderId, companyID, externalOrderId: "ORD-1" },
      previousStatus: "In Transit",
      newStatus: "RTO",
    });
    assert.strictEqual(auto1.success, true, "first automatic RTO should debit");

    const adminBlock = await adminAdjustWallet({
      companyID,
      amount: 120,
      direction: "debit",
      reasonKey: "rto",
      shipmentDetails: { awbNumber },
    });
    assert.strictEqual(adminBlock.success, false, "manual RTO after auto must fail");
    assert.match(adminBlock.message, /already been applied/i);

    const company2 = `${companyID}-B`;
    const shippingId2 = new mongoose.Types.ObjectId();
    const orderId2 = new mongoose.Types.ObjectId();
    const awb2 = `${awbNumber}B`;
    await Company.create({
      companyID: company2,
      companyName: `RTO Safety B ${Date.now()}`,
      walletEnabled: true,
    });
    await Wallet.create({ companyID: company2, balance: 300, totalCredit: 300, totalDebit: 0 });
    await Order.create({
      _id: orderId2,
      companyID: company2,
      externalOrderId: "ORD-B",
      payment_method: "Prepaid",
      uploadedBy,
    });
    await Shipping.create({
      _id: shippingId2,
      orderId: orderId2,
      awbNumber: awb2,
      shipmentId: `SHIP-B-${Date.now()}`,
    });
    await WalletTransaction.create({
      companyID: company2,
      type: "debit",
      amount: 90,
      balanceAfter: 210,
      category: "order_charge",
      referenceType: "order",
      referenceId: orderId2,
    });

    const manual1 = await applyAdminRtoWalletDebit({
      companyID: company2,
      amount: 90,
      awbNumber: awb2,
    });
    assert.strictEqual(manual1.success, true, "first manual RTO should succeed");

    const autoAfterManual = await applyRtoWalletChargeOnStatusTransition({
      shipping: { _id: shippingId2, awbNumber: awb2 },
      order: { _id: orderId2, companyID: company2, externalOrderId: "ORD-B" },
      previousStatus: "Shipped",
      newStatus: "RTO",
    });
    assert.strictEqual(autoAfterManual.duplicate || autoAfterManual.reason === "already_charged", true);

    const company3 = `${companyID}-C`;
    const shippingId3 = new mongoose.Types.ObjectId();
    const orderId3 = new mongoose.Types.ObjectId();
    const awb3 = `${awbNumber}C`;
    await Company.create({
      companyID: company3,
      companyName: `RTO Safety C ${Date.now()}`,
      walletEnabled: true,
    });
    await Wallet.create({ companyID: company3, balance: 400, totalCredit: 400, totalDebit: 0 });
    await Order.create({
      _id: orderId3,
      companyID: company3,
      externalOrderId: "ORD-C",
      payment_method: "Prepaid",
      uploadedBy,
    });
    await Shipping.create({
      _id: shippingId3,
      orderId: orderId3,
      awbNumber: awb3,
      shipmentId: `SHIP-C-${Date.now()}`,
    });
    await WalletTransaction.create({
      companyID: company3,
      type: "debit",
      amount: 70,
      balanceAfter: 330,
      category: "order_charge",
      referenceType: "order",
      referenceId: orderId3,
    });

    const [raceA, raceB] = await Promise.all([
      applyRtoWalletChargeOnStatusTransition({
        shipping: { _id: shippingId3, awbNumber: awb3 },
        order: { _id: orderId3, companyID: company3, externalOrderId: "ORD-C" },
        previousStatus: "Shipped",
        newStatus: "RTO",
      }),
      applyAdminRtoWalletDebit({
        companyID: company3,
        amount: 70,
        awbNumber: awb3,
      }),
    ]);

    const successes = [raceA, raceB].filter((r) => r.success === true).length;
    const duplicates = [raceA, raceB].filter((r) => r.duplicate || r.reason === "already_charged")
      .length;
    assert.strictEqual(successes, 1, "concurrent RTO paths should allow only one success");
    assert.ok(duplicates >= 1, "concurrent RTO paths should mark duplicate for the loser");

    const dupCount = await WalletTransaction.countDocuments({
      referenceType: RTO_REFERENCE_TYPE,
      referenceId: shippingId3,
    });
    assert.strictEqual(dupCount, 1, "only one RTO wallet transaction per shipping");

    const noAwb = await adminAdjustWallet({
      companyID: company3,
      amount: 10,
      direction: "debit",
      reasonKey: "rto",
      shipmentDetails: {},
    });
    assert.strictEqual(noAwb.success, false);

    console.log("walletRtoSafety.test.js: all assertions passed");
  } finally {
    const companies = [companyID, `${companyID}-B`, `${companyID}-C`];
    await WalletTransaction.deleteMany({ companyID: { $in: companies } });
    await Wallet.deleteMany({ companyID: { $in: companies } });
    const orders = await Order.find({ companyID: { $in: companies } }).select("_id").lean();
    await Shipping.deleteMany({ orderId: { $in: orders.map((o) => o._id) } });
    await Order.deleteMany({ companyID: { $in: companies } });
    await Company.deleteMany({ companyID: { $in: companies } });
    await mongoose.disconnect();
  }
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});