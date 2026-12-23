const CodSettlement = require("../../models/codSettlement.model");
const ClientRemittance = require("../../models/clientRemittance.model");
const {
  syncDeliveredCodSettlements,
  buildTabFilter,
} = require("../../services/codRemittance/syncCodSettlements");
const { settlementsToWorkbook } = require("../../services/codRemittance/exportCodRemittanceExcel");
const {
  assertAdminCodAccess,
  assertUserCodAccess,
  resolveCompanyScope,
  parsePagination,
  parseDateRange,
} = require("./helpers");

const {
  resolveCodRemittanceDisplayStatus,
} = require("../../services/codRemittance/codRemittanceDisplayStatus");
const { isSettlementEligibleForPayout } = require("../../services/codRemittance/payoutEligibility");
const { isRazorpayXConfigured, isRazorpayXEnabled } = require("../../config/razorpayXConfig");
const { hydrateCodSettlementsWithLiveShipping } = require("../../services/codRemittance/hydrateCodSettlementShipping");
const { getManualTransitionOptions } = require("../../services/codRemittance/manualCodRemittanceTransitions");

const mapSettlementRow = async (
  doc,
  remittanceMap,
  bankVerifiedCompanies,
  bankStatusByCompany,
  bankReasonByCompany,
  { includeManualOptions = false } = {}
) => {
  const remittanceRecord =
    doc.clientRemittanceId && remittanceMap
      ? remittanceMap.get(String(doc.clientRemittanceId))
      : null;
  const remittanceId = remittanceRecord?.remittanceId || "";
  const displayStatus = resolveCodRemittanceDisplayStatus({
    courierSettlementStatus: doc.courierSettlementStatus,
    clientRemittanceStatus: doc.clientRemittanceStatus,
    lockedForPayout: doc.lockedForPayout,
    clientRemittanceRecordStatus: remittanceRecord?.status || null,
  });
  const bankVerified = Boolean(bankVerifiedCompanies?.has(doc.companyID));
  const bankVerificationStatus = bankStatusByCompany?.get(doc.companyID) || "missing";
  const payoutEligibility = isSettlementEligibleForPayout(doc, {
    bankVerified,
    bankVerificationStatus,
    bankPayoutBlockReason: bankReasonByCompany?.get(doc.companyID) || "",
  });

  return {
    _id: doc._id,
    externalOrderId: doc.externalOrderId,
    awbNumber: doc.awbNumber,
    companyID: doc.companyID,
    companyName: doc.companyName,
    courierName: doc.courierName,
    codAmount: doc.codAmount,
    shippingStatus: doc.shippingStatus,
    deliveredAt: doc.deliveredAt,
    courierSettlementStatus: doc.courierSettlementStatus,
    clientRemittanceStatus: doc.clientRemittanceStatus,
    codRemittanceStatus: displayStatus,
    remittanceId,
    remittedAt: doc.remittedAt,
    utrNumber: doc.utrNumber,
    lockedForPayout: doc.lockedForPayout,
    payEligible: payoutEligibility.eligible,
    payIneligibleReason: payoutEligibility.reason,
    razorpayXEnabled: isRazorpayXEnabled() && isRazorpayXConfigured(),
    manualStatusOptions: includeManualOptions
      ? getManualTransitionOptions(doc, remittanceRecord?.status || null)
      : undefined,
  };
};

const buildListFilter = (req, { userMode = false } = {}) => {
  const filter = {};
  const companyID = userMode
    ? req.user.companyID
    : resolveCompanyScope(req.user, req.query.companyId);
  if (companyID) filter.companyID = companyID;

  const tab = req.query.tab || "all";
  Object.assign(filter, buildTabFilter(tab === "all" ? "" : tab));

  const search = String(req.query.search || "").trim();
  if (search) {
    filter.$or = [
      { awbNumber: new RegExp(search, "i") },
      { externalOrderId: new RegExp(search, "i") },
    ];
  }

  const courierStatus = req.query.courierStatus;
  if (courierStatus) filter.courierSettlementStatus = courierStatus;

  const clientStatus = req.query.clientStatus;
  if (clientStatus) filter.clientRemittanceStatus = clientStatus;

  const deliveredRange = parseDateRange(req.query);
  if (deliveredRange) filter.deliveredAt = deliveredRange;

  return filter;
};

const loadRemittanceMap = async (docs) => {
  const ids = [
    ...new Set(
      docs.map((d) => d.clientRemittanceId).filter(Boolean).map(String)
    ),
  ];
  if (!ids.length) return new Map();
  const remittances = await ClientRemittance.find({ _id: { $in: ids } })
    .select("remittanceId status")
    .lean();
  return new Map(remittances.map((r) => [String(r._id), r]));
};

const CompanyBankAccount = require("../../models/companyBankAccount.model");

const {
  isBankEligibleForCodPayout,
  getBankPayoutEligibilityReason,
} = require("../../services/codRemittance/bankAccountPayoutEligibility");
const { loadPayoutBankByCompany } = require("../../services/codRemittance/companyBankAccounts");

const loadBankVerificationByCompany = async (companyIds) => {
  const ids = [...new Set(companyIds.filter(Boolean))];
  const verified = new Set();
  const statusByCompany = new Map();
  const reasonByCompany = new Map();
  if (!ids.length) return { verified, statusByCompany, reasonByCompany };
  const activeByCompany = await loadPayoutBankByCompany(ids);
  for (const companyID of ids) {
    const row = activeByCompany.get(companyID);
    if (!row) {
      statusByCompany.set(companyID, "missing");
      reasonByCompany.set(
        companyID,
        "No active payout bank account configured for this company."
      );
      continue;
    }
    const eligibility = getBankPayoutEligibilityReason(row);
    statusByCompany.set(companyID, row.verificationStatus || "pending");
    reasonByCompany.set(companyID, eligibility.reason || "");
    if (isBankEligibleForCodPayout(row)) verified.add(companyID);
  }
  return { verified, statusByCompany, reasonByCompany };
};

const listAdminSettlements = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = resolveCompanyScope(req.user, req.query.companyId);
    const shouldSync =
      req.query.sync === "1" ||
      req.query.sync === "true" ||
      String(req.query.sync || "").toLowerCase() === "yes";
    if (shouldSync) {
      await syncDeliveredCodSettlements({ companyID: companyID || undefined });
    }

    const filter = buildListFilter(req);
    const { page, perPage, skip } = parsePagination(req.query);

    const [total, docsRaw] = await Promise.all([
      CodSettlement.countDocuments(filter),
      CodSettlement.find(filter)
        .sort({ deliveredAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
    ]);

    const docs = await hydrateCodSettlementsWithLiveShipping(docsRaw);
    const remittanceMap = await loadRemittanceMap(docs);
    const {
      verified: bankVerifiedCompanies,
      statusByCompany: bankStatusByCompany,
      reasonByCompany: bankReasonByCompany,
    } = await loadBankVerificationByCompany(docs.map((d) => d.companyID));
    const rows = await Promise.all(
      docs.map((d) =>
        mapSettlementRow(
          d,
          remittanceMap,
          bankVerifiedCompanies,
          bankStatusByCompany,
          bankReasonByCompany,
          { includeManualOptions: true }
        )
      )
    );

    return res.json({
      success: true,
      data: rows,
      razorpayXEnabled: isRazorpayXEnabled() && isRazorpayXConfigured(),
      pagination: {
        page,
        perPage,
        total,
        totalPages: Math.ceil(total / perPage) || 1,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const listUserSettlements = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    if (!req.user.companyID) {
      return res.status(400).json({ success: false, message: "Company not found" });
    }
    const shouldSync =
      req.query.sync === "1" ||
      req.query.sync === "true" ||
      String(req.query.sync || "").toLowerCase() === "yes";
    if (shouldSync) {
      await syncDeliveredCodSettlements({ companyID: req.user.companyID });
    }

    const filter = buildListFilter(req, { userMode: true });
    const clientTab = req.query.tab;
    if (clientTab && clientTab !== "all") {
      Object.assign(filter, buildTabFilter(clientTab));
    }

    const { page, perPage, skip } = parsePagination(req.query);
    const [total, docsRaw] = await Promise.all([
      CodSettlement.countDocuments(filter),
      CodSettlement.find(filter)
        .sort({ deliveredAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
    ]);

    const docs = await hydrateCodSettlementsWithLiveShipping(docsRaw);
    const remittanceMap = await loadRemittanceMap(docs);
    const {
      verified: bankVerifiedCompanies,
      statusByCompany: bankStatusByCompany,
      reasonByCompany: bankReasonByCompany,
    } = await loadBankVerificationByCompany([req.user.companyID]);
    const rows = await Promise.all(
      docs.map((d) =>
        mapSettlementRow(
          d,
          remittanceMap,
          bankVerifiedCompanies,
          bankStatusByCompany,
          bankReasonByCompany
        )
      )
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { page, perPage, total, totalPages: Math.ceil(total / perPage) || 1 },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const exportAdminSettlements = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const filter = buildListFilter(req);
    const docs = await CodSettlement.find(filter)
      .sort({ deliveredAt: -1 })
      .limit(10000)
      .lean();
    const remittanceMap = await loadRemittanceMap(docs);
    const {
      verified: bankVerifiedCompanies,
      statusByCompany: bankStatusByCompany,
      reasonByCompany: bankReasonByCompany,
    } = await loadBankVerificationByCompany(docs.map((d) => d.companyID));
    const rows = await Promise.all(
      docs.map((d) =>
        mapSettlementRow(
          d,
          remittanceMap,
          bankVerifiedCompanies,
          bankStatusByCompany,
          bankReasonByCompany
        )
      )
    );
    const buffer = settlementsToWorkbook(rows);
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="cod-remittance-admin.xlsx"'
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    return res.send(buffer);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const exportUserSettlements = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const filter = buildListFilter(req, { userMode: true });
    const docs = await CodSettlement.find(filter)
      .sort({ deliveredAt: -1 })
      .limit(10000)
      .lean();
    const remittanceMap = await loadRemittanceMap(docs);
    const {
      verified: bankVerifiedCompanies,
      statusByCompany: bankStatusByCompany,
      reasonByCompany: bankReasonByCompany,
    } = await loadBankVerificationByCompany([req.user.companyID]);
    const rows = await Promise.all(
      docs.map((d) =>
        mapSettlementRow(
          d,
          remittanceMap,
          bankVerifiedCompanies,
          bankStatusByCompany,
          bankReasonByCompany
        )
      )
    );
    const buffer = settlementsToWorkbook(rows, { sheetName: "My COD Remittance" });
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="cod-remittance.xlsx"'
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    return res.send(buffer);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  listAdminSettlements,
  listUserSettlements,
  exportAdminSettlements,
  exportUserSettlements,
};