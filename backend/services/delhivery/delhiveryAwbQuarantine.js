const DelhiveryAwb = require("../../models/delhiveryAwb.model");

/**
 * Move claimed pool rows to quarantined (preserves record for investigation).
 */
const quarantineDelhiveryAwbs = async (entries = []) => {
  const at = new Date();
  let quarantined = 0;

  for (const entry of entries) {
    if (!entry?.awbId) continue;
    const result = await DelhiveryAwb.findOneAndUpdate(
      {
        _id: entry.awbId,
        status: "available",
      },
      {
        $set: {
          status: "quarantined",
          quarantineReason: String(entry.reason || "").slice(0, 1000),
          quarantinedAt: at,
        },
        $unset: { assignedOrder: "" },
      },
      { new: true }
    );
    if (result) quarantined += 1;
  }

  return { quarantined };
};

const quarantineDelhiveryAwbsByNumber = async (awbNumbers = [], reason = "") => {
  const unique = [...new Set(awbNumbers.map((n) => String(n || "").trim()).filter(Boolean))];
  if (!unique.length) {
    return { quarantined: 0, matched: 0 };
  }

  const rows = await DelhiveryAwb.find({
    awbNumber: { $in: unique },
    status: "available",
  })
    .select("_id awbNumber")
    .lean();

  const q = await quarantineDelhiveryAwbs(
    rows.map((r) => ({
      awbId: r._id,
      awbNumber: r.awbNumber,
      reason,
    }))
  );

  return { quarantined: q.quarantined, matched: rows.length };
};

module.exports = {
  quarantineDelhiveryAwbs,
  quarantineDelhiveryAwbsByNumber,
};