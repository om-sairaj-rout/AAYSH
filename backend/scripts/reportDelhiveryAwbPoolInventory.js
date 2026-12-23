/**
 * Read-only Delhivery AWB pool inventory report (POOL/TST/quarantined/available).
 * Usage: node scripts/reportDelhiveryAwbPoolInventory.js
 */
require("dotenv").config();
const mongoose = require("mongoose");
const DelhiveryAwb = require("../models/delhiveryAwb.model");
const { availableClaimFilter } = require("../services/delhivery/delhiveryAwbAssignment");

const POOL_PREFIX_RE = /^POOL/i;
const TST_PREFIX_RE = /^TST/i;

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const [availableRows, quarantinedRows, bookedCount] = await Promise.all([
    DelhiveryAwb.find(availableClaimFilter)
      .sort({ createdAt: 1 })
      .select("awbNumber source createdAt assignedOrder")
      .lean(),
    DelhiveryAwb.find({ status: "quarantined" })
      .sort({ quarantinedAt: -1 })
      .select("awbNumber quarantineReason quarantinedAt source")
      .lean(),
    DelhiveryAwb.countDocuments({ status: "booked" }),
  ]);

  const classify = (rows) =>
    rows.map((r) => ({
      awbNumber: r.awbNumber,
      source: r.source,
      createdAt: r.createdAt,
      poolPrefix: POOL_PREFIX_RE.test(r.awbNumber),
      tstPrefix: TST_PREFIX_RE.test(r.awbNumber),
      numeric12: /^\d{10,16}$/.test(r.awbNumber),
    }));

  console.log(
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        counts: {
          availableClaimable: availableRows.length,
          booked: bookedCount,
          quarantined: quarantinedRows.length,
        },
        availableOldestFirst: classify(availableRows),
        quarantined: quarantinedRows,
        notes: [
          "POOL/TST prefixes are accepted by isValidAwbNumber when returned from Delhivery Fetch Waybill API.",
          "Quarantined rows are excluded from claim (status !== available).",
        ],
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});