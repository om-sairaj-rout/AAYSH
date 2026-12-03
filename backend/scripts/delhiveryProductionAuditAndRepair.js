/**
 * Audit + repair Delhivery pool, manifests, and wrongful pre-manifest wallet debits.
 *
 *   node scripts/delhiveryProductionAuditAndRepair.js           # audit only
 *   node scripts/delhiveryProductionAuditAndRepair.js --execute
 */
require("dotenv").config();
const mongoose = require("mongoose");
const {
  runDelhiverySystemRepair,
  summarizeDelhiveryHealth,
} = require("../services/delhivery/delhiverySystemRepair");
const { DELHIVERY_SHIP_FLOW_VERSION } = require("../services/delhivery/delhiveryShipFlowVersion");

const execute = process.argv.includes("--execute");

(async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    console.error("MONGODB_URI not set");
    process.exit(1);
  }
  await mongoose.connect(uri);

  console.log("Delhivery ship flow version:", DELHIVERY_SHIP_FLOW_VERSION);
  const before = await summarizeDelhiveryHealth();
  console.log("Health before:", JSON.stringify(before, null, 2));

  if (!execute) {
    console.log("\nDry run only. Re-run with --execute to repair.");
    await mongoose.disconnect();
    return;
  }

  const result = await runDelhiverySystemRepair({ dryRun: false });
  console.log("\nRepair result:", JSON.stringify(result, null, 2));
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});