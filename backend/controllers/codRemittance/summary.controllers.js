const CodSettlement = require("../../models/codSettlement.model");
const {
  syncDeliveredCodSettlements,
  roundMoney,
} = require("../../services/codRemittance/syncCodSettlements");
const {
  assertAdminCodAccess,
  assertUserCodAccess,
  resolveCompanyScope,
} = require("./helpers");

const aggregateSummary = async (companyID) => {
  const match = companyID ? { companyID } : {};
  const rows = await CodSettlement.aggregate([
    { $match: match },
    {
      $group: {
        _id: null,
        totalCodCollected: { $sum: "$codAmount" },
        pendingFromCourier: {
          $sum: {
            $cond: [
              { $eq: ["$courierSettlementStatus", "courier_pending"] },
              "$codAmount",
              0,
            ],
          },
        },
        pendingClientPayout: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$courierSettlementStatus", "verified"] },
                  { $eq: ["$clientRemittanceStatus", "ready_for_payout"] },
                ],
              },
              "$codAmount",
              0,
            ],
          },
        },
        totalRemitted: {
          $sum: {
            $cond: [
              { $eq: ["$clientRemittanceStatus", "remitted"] },
              "$codAmount",
              0,
            ],
          },
        },
      },
    },
  ]);

  const stats = rows[0] || {};
  return {
    totalCodCollected: roundMoney(stats.totalCodCollected),
    pendingFromCourier: roundMoney(stats.pendingFromCourier),
    pendingClientPayout: roundMoney(stats.pendingClientPayout),
    totalRemitted: roundMoney(stats.totalRemitted),
  };
};

const getAdminCodSummary = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = resolveCompanyScope(req.user, req.query.companyId);
    await syncDeliveredCodSettlements({ companyID: companyID || undefined });
    const summary = await aggregateSummary(companyID);
    return res.json({ success: true, summary });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getUserCodSummary = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    if (!companyID) {
      return res.status(400).json({ success: false, message: "Company not found" });
    }
    await syncDeliveredCodSettlements({ companyID });
    const summary = await aggregateSummary(companyID);
    return res.json({
      success: true,
      summary: {
        totalCodCollected: summary.totalCodCollected,
        pendingFromCourier: summary.pendingFromCourier,
        pendingRemittance: summary.pendingClientPayout,
        totalRemitted: summary.totalRemitted,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getAdminCodSummary, getUserCodSummary, aggregateSummary };