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

const mapSettlementRow = async (doc, remittanceMap) => {
  const remittanceId =
    doc.clientRemittanceId && remittanceMap
      ? remittanceMap.get(String(doc.clientRemittanceId))?.remittanceId || ""
      : "";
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
    remittanceId,
    remittedAt: doc.remittedAt,
    utrNumber: doc.utrNumber,
    lockedForPayout: doc.lockedForPayout,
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
    .select("remittanceId")
    .lean();
  return new Map(remittances.map((r) => [String(r._id), r]));
};

const listAdminSettlements = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = resolveCompanyScope(req.user, req.query.companyId);
    await syncDeliveredCodSettlements({ companyID: companyID || undefined });

    const filter = buildListFilter(req);
    const { page, perPage, skip } = parsePagination(req.query);

    const [total, docs] = await Promise.all([
      CodSettlement.countDocuments(filter),
      CodSettlement.find(filter)
        .sort({ deliveredAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
    ]);

    const remittanceMap = await loadRemittanceMap(docs);
    const rows = await Promise.all(
      docs.map((d) => mapSettlementRow(d, remittanceMap))
    );

    return res.json({
      success: true,
      data: rows,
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
    await syncDeliveredCodSettlements({ companyID: req.user.companyID });

    const filter = buildListFilter(req, { userMode: true });
    const clientTab = req.query.tab;
    if (clientTab && clientTab !== "all") {
      Object.assign(filter, buildTabFilter(clientTab));
    }

    const { page, perPage, skip } = parsePagination(req.query);
    const [total, docs] = await Promise.all([
      CodSettlement.countDocuments(filter),
      CodSettlement.find(filter)
        .sort({ deliveredAt: -1 })
        .skip(skip)
        .limit(perPage)
        .lean(),
    ]);

    const remittanceMap = await loadRemittanceMap(docs);
    const rows = await Promise.all(
      docs.map((d) => mapSettlementRow(d, remittanceMap))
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
    const rows = await Promise.all(
      docs.map((d) => mapSettlementRow(d, remittanceMap))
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
    const rows = await Promise.all(
      docs.map((d) => mapSettlementRow(d, remittanceMap))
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