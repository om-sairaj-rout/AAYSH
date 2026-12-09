const Company = require("../../models/company.model");
const User = require("../../models/user.model");

const normalizeCompanyID = (value) =>
  String(value || "").trim().toUpperCase();

const buildCompanySelectorFilter = (user) => {
  if (!user) {
    return { companyID: "__NONE__" };
  }

  if (user.role === "admin") {
    return {};
  }

  const companyID = normalizeCompanyID(user.companyID);
  if (!companyID) {
    return { companyID: "__NONE__" };
  }

  return { companyID };
};

const getCompanySelectorOptions = async (req, res) => {
  try {
    const filter = buildCompanySelectorFilter(req.user);

    const companies = await Company.find(filter)
      .select("companyID companyName gstin walletEnabled isActive")
      .sort({ companyName: 1 })
      .lean();

    if (!companies.length) {
      return res.status(200).json({ success: true, companies: [] });
    }

    const companyIds = companies.map((company) => company.companyID);
    const userCounts = await User.aggregate([
      { $match: { companyID: { $in: companyIds } } },
      { $group: { _id: "$companyID", count: { $sum: 1 } } },
    ]);

    const countMap = userCounts.reduce((acc, row) => {
      acc[row._id] = row.count;
      return acc;
    }, {});

    return res.status(200).json({
      success: true,
      companies: companies.map((company) => ({
        companyID: company.companyID,
        companyName: company.companyName,
        gstin: String(company.gstin || "").trim(),
        walletEnabled: Boolean(company.walletEnabled),
        isActive: company.isActive !== false,
        userCount: countMap[company.companyID] || 0,
      })),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = getCompanySelectorOptions;
module.exports.buildCompanySelectorFilter = buildCompanySelectorFilter;