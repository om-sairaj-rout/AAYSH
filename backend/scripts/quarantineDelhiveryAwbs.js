/**
 * Safely quarantine Delhivery pool AWBs (dry-run by default).
 *
 * Usage:
 *   node scripts/quarantineDelhiveryAwbs.js --awb POOL1796292231247
 *   node scripts/quarantineDelhiveryAwbs.js --awb POOL1796292231247 --execute
 *   node scripts/quarantineDelhiveryAwbs.js --all-pool-prefix --execute
 */
require("dotenv").config();
const mongoose = require("mongoose");
const DelhiveryAwb = require("../models/delhiveryAwb.model");
const {
  quarantineDelhiveryAwbsByNumber,
} = require("../services/delhivery/delhiveryAwbQuarantine");

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const allPool = args.includes("--all-pool-prefix");
const awbFlags = [];
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--awb" && args[i + 1]) {
    awbFlags.push(args[i + 1]);
    i += 1;
  }
}

const MANUAL_REASON =
  "Manual quarantine (ops script): Delhivery unable to consume waybill / confirmed bad pool row";

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  let targets = awbFlags;
  if (allPool) {
    const rows = await DelhiveryAwb.find({
      status: "available",
      awbNumber: /^POOL/i,
    })
      .select("awbNumber")
      .lean();
    targets = [...new Set([...targets, ...rows.map((r) => r.awbNumber)])];
  }

  if (!targets.length) {
    console.error("No AWBs specified. Use --awb <number> or --all-pool-prefix");
    process.exit(1);
  }

  const preview = await DelhiveryAwb.find({
    awbNumber: { $in: targets },
  })
    .select("awbNumber status quarantineReason")
    .lean();

  const plan = {
    mode: execute ? "execute" : "dry-run",
    targets,
    current: preview,
    wouldQuarantine: preview
      .filter((r) => r.status === "available")
      .map((r) => r.awbNumber),
    skipped: preview
      .filter((r) => r.status !== "available")
      .map((r) => ({ awbNumber: r.awbNumber, status: r.status })),
  };

  console.log(JSON.stringify(plan, null, 2));

  if (!execute) {
    console.log("\nDry-run only. Re-run with --execute to apply quarantine.");
    await mongoose.disconnect();
    return;
  }

  const result = await quarantineDelhiveryAwbsByNumber(
    plan.wouldQuarantine,
    MANUAL_REASON
  );
  console.log(JSON.stringify({ applied: result }, null, 2));
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});