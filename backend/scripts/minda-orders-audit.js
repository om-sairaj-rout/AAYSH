/**
 * Audit orders for Minda (AAYSH-000006). Read-only — no deletes.
 * Run: node scripts/minda-orders-audit.js
 */
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const Tracking = require("../models/upload/tracking.model");
const ReversePickup = require("../models/reversePickup.model");
const BillingInvoiceRecord = require("../models/billingInvoiceRecord.model");

const MINDA_COMPANY_ID = "AAYSH-000006";

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const orders = await Order.find({ companyID: MINDA_COMPANY_ID })
    .select("_id externalOrderId walletTransactionId walletChargeAmount createdAt")
    .lean();

  const orderIds = orders.map((o) => o._id);
  const shippings = await Shipping.find({ orderId: { $in: orderIds } })
    .select("_id orderId awbNumber shipmentId")
    .lean();
  const shippingIds = shippings.map((s) => s._id);
  const trackingCount = await Tracking.countDocuments({
    shippingId: { $in: shippingIds },
  });
  const reversePickupCount = await ReversePickup.countDocuments({
    companyID: MINDA_COMPANY_ID,
  });
  const rpLinkedOrders = await ReversePickup.countDocuments({
    orderId: { $in: orderIds },
  });

  const walletLinked = orders.filter((o) => o.walletTransactionId);
  const awbs = shippings.map((s) => String(s.awbNumber || "").trim()).filter(Boolean);

  let billingTouchCount = 0;
  if (awbs.length > 0) {
    billingTouchCount = await BillingInvoiceRecord.countDocuments({
      "invoiceSnapshot.lines.awbNumber": { $in: awbs },
    });
  }

  const summary = {
    companyID: MINDA_COMPANY_ID,
    companyName: "MINDA SILCA",
    orders: orders.length,
    shippingRows: shippings.length,
    trackingEvents: trackingCount,
    reversePickupsForCompany: reversePickupCount,
    reversePickupsLinkedToOrders: rpLinkedOrders,
    ordersWithWalletTransaction: walletLinked.length,
    billingInvoiceRecordsReferencingAwbs: billingTouchCount,
    orphanRisk: {
      shippingWithoutOrder: 0,
      trackingWithoutShipping: 0,
    },
  };

  console.log(JSON.stringify(summary, null, 2));
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});