/**
 * One-shot: normalize legacy Delhivery AWB statuses to available/booked.
 * Reserved rows are verified on Delhivery; booked if tracking exists else released to available.
 *
 * Usage: node scripts/migrateDelhiveryAwbPool.js [--dry-run]
 */
require("dotenv").config();
const mongoose = require("mongoose");
const DelhiveryAwb = require("../models/delhiveryAwb.model");
const Shipping = require("../models/upload/shipping.model");
const { verifyDelhiveryWaybillsExist } = require("../services/delhivery/delhiveryCmuOutcomeVerify");

const dryRun = process.argv.includes("--dry-run");

const legacyStatuses = ["reserved", "assigned", "used", "failed"];

const run = async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error("MONGODB_URI not set");
    process.exit(1);
  }
  await mongoose.connect(uri);

  const legacy = await DelhiveryAwb.find({ status: { $in: legacyStatuses } }).lean();
  console.log(`Legacy AWB rows: ${legacy.length}`);

  for (const row of legacy) {
    let nextStatus = "available";
    let assignedOrder = null;

    if (row.assignedOrder) {
      const shipping = await Shipping.findOne({
        orderId: row.assignedOrder,
        courierName: "Delhivery",
        delhiveryManifestStatus: "success",
      }).lean();
      if (shipping?.awbNumber === row.awbNumber) {
        nextStatus = "booked";
        assignedOrder = row.assignedOrder;
      } else if (row.status === "reserved" || row.status === "assigned") {
        const verify = await verifyDelhiveryWaybillsExist([row.awbNumber]);
        if (verify.ok && verify.allExist) {
          nextStatus = "booked";
          assignedOrder = row.assignedOrder;
        }
      }
    }

    console.log(
      `${row.awbNumber}: ${row.status} -> ${nextStatus}` +
        (assignedOrder ? ` (order ${assignedOrder})` : "")
    );

    if (!dryRun) {
      const update = { $set: { status: nextStatus } };
      if (assignedOrder) {
        update.$set.assignedOrder = assignedOrder;
      } else {
        update.$unset = { assignedOrder: "" };
      }
      await DelhiveryAwb.updateOne({ _id: row._id }, update);
    }
  }

  const claimedAvailable = await DelhiveryAwb.find({
    status: "available",
    assignedOrder: { $ne: null },
  }).lean();
  console.log(`In-flight claims to clear: ${claimedAvailable.length}`);
  for (const row of claimedAvailable) {
    const shipping = await Shipping.findOne({
      orderId: row.assignedOrder,
      awbNumber: row.awbNumber,
      delhiveryManifestStatus: "success",
    }).lean();
    if (shipping) {
      if (!dryRun) {
        await DelhiveryAwb.updateOne(
          { _id: row._id },
          { $set: { status: "booked" } }
        );
      }
      console.log(`${row.awbNumber}: claim -> booked`);
    } else if (!dryRun) {
      await DelhiveryAwb.updateOne(
        { _id: row._id },
        { $unset: { assignedOrder: "" } }
      );
      console.log(`${row.awbNumber}: claim released`);
    }
  }

  await mongoose.disconnect();
  console.log(dryRun ? "Dry run complete." : "Migration complete.");
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});