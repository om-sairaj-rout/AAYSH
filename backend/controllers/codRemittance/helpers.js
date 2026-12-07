const { userCanAccess, isUnrestrictedAdmin } = require("../../utils/permissions");

const canViewAllCompanies = (user) => user?.role === "admin";

const resolveCompanyScope = (user, companyIdQuery) => {
  if (canViewAllCompanies(user)) {
    return companyIdQuery && companyIdQuery !== "ALL" ? companyIdQuery : null;
  }
  return user?.companyID || null;
};

const assertAdminCodAccess = (user, action = "read") => {
  if (isUnrestrictedAdmin(user)) return true;
  if (user?.role !== "admin") return false;
  return userCanAccess(user, "codRemittanceAdmin", action);
};

const assertUserCodAccess = (user, action = "read") => {
  if (isUnrestrictedAdmin(user)) return true;
  return userCanAccess(user, "codRemittance", action);
};

const parsePagination = (query) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const perPage = Math.min(100, Math.max(1, parseInt(query.per_page, 10) || 20));
  return { page, perPage, skip: (page - 1) * perPage };
};

const parseDateRange = (query) => {
  const from = query.fromDate || query.from;
  const to = query.toDate || query.to;
  const range = {};
  if (from) {
    const start = new Date(from);
    if (!Number.isNaN(start.getTime())) {
      start.setHours(0, 0, 0, 0);
      range.$gte = start;
    }
  }
  if (to) {
    const end = new Date(to);
    if (!Number.isNaN(end.getTime())) {
      end.setHours(23, 59, 59, 999);
      range.$lte = end;
    }
  }
  return Object.keys(range).length ? range : null;
};

module.exports = {
  canViewAllCompanies,
  resolveCompanyScope,
  assertAdminCodAccess,
  assertUserCodAccess,
  parsePagination,
  parseDateRange,
};