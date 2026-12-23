const {
  releaseClaimedDelhiveryAwbs,
} = require("./delhiveryAwbAssignment");
const { quarantineDelhiveryAwbs } = require("./delhiveryAwbQuarantine");
const {
  detectWaybillConsumptionRejections,
} = require("./delhiveryAwbConsumptionRejection");

/**
 * After a definitive manifest failure, release claimable AWBs or quarantine
 * those Delhivery explicitly rejected for waybill consumption.
 * Skips release/quarantine when Delhivery already created the shipment.
 */
const releaseOrQuarantineFailedManifestAwbs = async (
  claimedAwbs = [],
  apiResult,
  { verify = null } = {}
) => {
  if (!claimedAwbs.length) {
    return { released: 0, quarantined: 0 };
  }

  if (verify?.ok && verify.allExist) {
    return { released: 0, quarantined: 0, skipped: "SHIPMENT_EXISTS" };
  }

  const rejections = detectWaybillConsumptionRejections(apiResult);
  const reasonByWaybill = new Map(
    rejections.map((r) => [r.waybill, r.reason])
  );

  const toQuarantine = [];
  const toRelease = [];

  for (const claimed of claimedAwbs) {
    const waybill = String(claimed.awbNumber || "").trim();
    if (reasonByWaybill.has(waybill)) {
      toQuarantine.push({
        awbId: claimed.awbId,
        awbNumber: waybill,
        reason: reasonByWaybill.get(waybill),
      });
    } else {
      toRelease.push(claimed);
    }
  }

  let quarantined = 0;
  if (toQuarantine.length) {
    const q = await quarantineDelhiveryAwbs(toQuarantine);
    quarantined = q.quarantined;
  }

  let released = 0;
  if (toRelease.length) {
    const r = await releaseClaimedDelhiveryAwbs(
      toRelease.map((row) => row.awbId)
    );
    released = r.released || 0;
  }

  return { released, quarantined };
};

module.exports = {
  releaseOrQuarantineFailedManifestAwbs,
};