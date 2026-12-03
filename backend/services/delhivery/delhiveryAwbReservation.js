/**
 * @deprecated Use delhiveryAwbAssignment.js. Legacy export names kept for gradual migration.
 */
const assignment = require("./delhiveryAwbAssignment");

module.exports = {
  reserveDelhiveryAwbForOrder: assignment.claimDelhiveryAwbForOrder,
  reserveDelhiveryAwbsForOrder: assignment.claimDelhiveryAwbsForOrder,
  releaseReservedDelhiveryAwbs: assignment.releaseClaimedDelhiveryAwbs,
  releaseReservedDelhiveryAwbsDetailed: async (awbIds) => {
    const r = await assignment.releaseClaimedDelhiveryAwbs(awbIds);
    return {
      expected: awbIds.length,
      released: r.released,
      matched: r.matched,
      releasedIds: [],
      releasedNumbers: [],
      pendingIds: [],
    };
  },
  releaseReservedDelhiveryAwbsForOrder: assignment.releaseClaimedDelhiveryAwbsForOrder,
  countReservedDelhiveryAwbsForOrder: async (orderId) => {
    const rows = await assignment.listClaimedAwbsForOrder(orderId, 100);
    return rows.length;
  },
  markDelhiveryAwbsBooked: assignment.markDelhiveryAwbsBooked,
  ...assignment,
};