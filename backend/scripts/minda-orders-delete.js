/**
 * Backup + delete orders for MINDA SILCA (AAYSH-000006) only.
 *
 * Audit counts (stdout): node scripts/minda-orders-delete.js
 * Write backup JSON:      node scripts/minda-orders-delete.js --backup
 * Delete (irreversible):  CONFIRM_DELETE_MINDA=YES node scripts/minda-orders-delete.js --delete
 */
require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const Tracking = require("../models/upload/tracking.model");
const ReversePickup = require("../models/reversePickup.model");
const BillingInvoiceRecord = require("../models/billingInvoiceRecord.model");
const Awb = require("../models/awb/awb.model");
const PickupSchedule = require("../models/pickupSchedule.model");
const DelhiveryPickupRequest = require("../models/delhiveryPickupRequest.model");
const DelhiveryPickupPendingPackage = require("../models/delhiveryPickupPendingPackage.model");
const WhatsappNotification = require("../models/whatsappNotification.model");

const MINDA_COMPANY_ID = "AAYSH-000006";
const BACKUP_DIR = path.join(__dirname, "backups");

const collectScope = async () => {
  const orders = await Order.find({ companyID: MINDA_COMPANY_ID }).lean();
  const orderIds = orders.map((o) => o._id);
  const shippings = orderIds.length
    ? await Shipping.find({ orderId: { $in: orderIds } }).lean()
    : [];
  const shippingIds = shippings.map((s) => s._id);
  const awbs = shippings
    .map((s) => String(s.awbNumber || "").trim())
  .filter(Boolean);

  const [
    trackingCount,
    trackingRows,
    reversePickupCompany,
    reversePickupLinked,
    billingRefs,
    awbAssigned,
    pickupSchedules,
    delhiveryRequests,
    delhiveryPending,
    whatsappNotices,
  ] = await Promise.all([
    shippingIds.length
      ? Tracking.countDocuments({ shippingId: { $in: shippingIds } })
      : 0,
    shippingIds.length
      ? Tracking.find({ shippingId: { $in: shippingIds } }).lean()
      : [],
    ReversePickup.countDocuments({ companyID: MINDA_COMPANY_ID }),
    orderIds.length
      ? ReversePickup.countDocuments({ orderId: { $in: orderIds } })
      : 0,
    awbs.length
      ? BillingInvoiceRecord.countDocuments({
          "invoiceSnapshot.lines.awbNumber": { $in: awbs },
        })
      : 0,
    orderIds.length
      ? Awb.countDocuments({ assignedOrder: { $in: orderIds } })
      : 0,
    orderIds.length
      ? PickupSchedule.countDocuments({
          $or: [
            { orderId: { $in: orderIds } },
            { orderIds: { $in: orderIds } },
          ],
        })
      : 0,
    orderIds.length
      ? DelhiveryPickupRequest.countDocuments({ orderId: { $in: orderIds } })
      : 0,
    orderIds.length
      ? DelhiveryPickupPendingPackage.countDocuments({
          orderId: { $in: orderIds },
        })
      : 0,
    orderIds.length
      ? WhatsappNotification.countDocuments({ orderId: { $in: orderIds } })
      : 0,
  ]);

  const walletLinked = orders.filter((o) => o.walletTransactionId).length;

  return {
    orders,
    orderIds,
    shippings,
    shippingIds,
    trackingRows,
    summary: {
      companyID: MINDA_COMPANY_ID,
      companyName: "MINDA SILCA",
      orders: orders.length,
      shippingRows: shippings.length,
      trackingEvents: trackingCount,
      reversePickupsForCompany: reversePickupCompany,
      reversePickupsLinkedToOrders: reversePickupLinked,
      ordersWithWalletTransaction: walletLinked,
      billingInvoiceRecordsReferencingAwbs: billingRefs,
      awbsAssignedToOrders: awbAssigned,
      pickupSchedulesReferencingOrders: pickupSchedules,
      delhiveryPickupRequests: delhiveryRequests,
      delhiveryPickupPendingPackages: delhiveryPending,
      whatsappNotifications: whatsappNotices,
    },
  };
};

const writeBackup = (scope) => {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(
    BACKUP_DIR,
    `minda-orders-${stamp}.json`
  );
  const payload = {
    exportedAt: new Date().toISOString(),
    companyID: MINDA_COMPANY_ID,
    summary: scope.summary,
    orders: scope.orders,
    shippings: scope.shippings,
    tracking: scope.trackingRows,
  };
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf8");
  return filePath;
};

const deleteScope = async (scope) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const { orderIds, shippingIds } = scope;

    if (shippingIds.length) {
      await Tracking.deleteMany({ shippingId: { $in: shippingIds } }).session(
        session
      );
    }

    if (orderIds.length) {
      await DelhiveryPickupPendingPackage.deleteMany({
        orderId: { $in: orderIds },
      }).session(session);
      await DelhiveryPickupRequest.deleteMany({
        orderId: { $in: orderIds },
      }).session(session);
      await WhatsappNotification.deleteMany({
        orderId: { $in: orderIds },
      }).session(session);

      await PickupSchedule.updateMany(
        { orderId: { $in: orderIds } },
        { $unset: { orderId: "" } }
      ).session(session);
      await PickupSchedule.updateMany(
        { orderIds: { $in: orderIds } },
        { $pull: { orderIds: { $in: orderIds } } }
      ).session(session);
      await PickupSchedule.updateMany(
        { "completedOrders.orderId": { $in: orderIds } },
        { $pull: { completedOrders: { orderId: { $in: orderIds } } } }
      ).session(session);

      await Shipping.deleteMany({ orderId: { $in: orderIds } }).session(session);
      await Awb.updateMany(
        { assignedOrder: { $in: orderIds } },
        { $set: { status: "available", assignedOrder: null } }
      ).session(session);
      await Order.deleteMany({ _id: { $in: orderIds } }).session(session);
    }

    await session.commitTransaction();
  } catch (err) {
    await session.abortTransaction();
    throw err;
  } finally {
    session.endSession();
  }
};

const run = async () => {
  const modeDelete = process.argv.includes("--delete");
  const modeBackup = process.argv.includes("--backup") || modeDelete;

  await mongoose.connect(process.env.MONGODB_URI);
  const scope = await collectScope();

  console.log(JSON.stringify(scope.summary, null, 2));

  if (scope.summary.ordersWithWalletTransaction > 0) {
    console.warn(
      "WARNING: Some orders have walletTransactionId — review before delete."
    );
  }
  if (scope.summary.billingInvoiceRecordsReferencingAwbs > 0) {
    console.warn(
      "WARNING: Billing history references AWBs on these orders."
    );
  }

  let backupPath = null;
  if (modeBackup && scope.orders.length) {
    backupPath = writeBackup(scope);
    console.log(`Backup written: ${backupPath}`);
  }

  if (modeDelete) {
    if (process.env.CONFIRM_DELETE_MINDA !== "YES") {
      console.error(
        "Refusing delete: set CONFIRM_DELETE_MINDA=YES to proceed."
      );
      process.exit(1);
    }
    if (!backupPath) {
      backupPath = writeBackup(scope);
      console.log(`Backup written: ${backupPath}`);
    }
    await deleteScope(scope);
    const after = await Order.countDocuments({ companyID: MINDA_COMPANY_ID });
    console.log(
      JSON.stringify(
        { deletedOrders: scope.summary.orders, ordersRemaining: after },
        null,
        2
      )
    );
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});