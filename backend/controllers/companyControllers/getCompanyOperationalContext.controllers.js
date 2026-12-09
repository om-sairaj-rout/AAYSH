const Company = require("../../models/company.model");
const User = require("../../models/user.model");
const { resolveRateCompanyID } = require("../../utils/companyScope");

const normalizeCompanyID = (value) =>
  String(value || "").trim().toUpperCase();

const resolveCompanyOwner = (company, users = []) => {
  return (
    users.find(
      (user) =>
        company?.ownerId && String(user._id) === String(company.ownerId)
    ) ||
    users.find((user) => user.companyRole === "owner") ||
    users[0] ||
    null
  );
};

const getCompanyOperationalContext = async (req, res) => {
  try {
    const requestedID = normalizeCompanyID(req.params.companyID);
    if (!requestedID) {
      return res.status(400).json({
        success: false,
        message: "companyID is required.",
      });
    }

    const scope = resolveRateCompanyID(req, requestedID);
    if (!scope.ok) {
      return res.status(scope.status).json({
        success: false,
        message: scope.message,
      });
    }

    const companyID = scope.companyID;

    const [company, users] = await Promise.all([
      Company.findOne({ companyID })
        .select(
          "companyID companyName address zip_code city state country gstin ownerId"
        )
        .lean(),
      User.find({ companyID })
        .select("fullName companyName mobile_number companyRole")
        .lean(),
    ]);

    if (!users.length && !company) {
      return res.status(404).json({
        success: false,
        message: "Company not found",
      });
    }

    const owner = resolveCompanyOwner(company, users);
    const consignorContacts = users.map((companyUser) => ({
      name: String(
        companyUser.fullName || companyUser.companyName || company?.companyName || ""
      ).trim(),
      companyName: String(
        companyUser.companyName || company?.companyName || ""
      ).trim(),
      phone: String(companyUser.mobile_number || "").trim(),
      role: companyUser.companyRole || "",
    }));

    const resolvedCompany =
      company ||
      ({
        companyID,
        companyName: users[0]?.companyName || companyID,
        address: users[0]?.address || "",
        zip_code: users[0]?.zip_code || "",
        city: users[0]?.city || "",
        state: users[0]?.state || "",
        country: users[0]?.country || "India",
        gstin: users[0]?.gstin || "",
      });

    return res.status(200).json({
      success: true,
      company: {
        companyID: resolvedCompany.companyID,
        companyName: resolvedCompany.companyName,
        address: resolvedCompany.address || "",
        zip_code: resolvedCompany.zip_code || "",
        city: resolvedCompany.city || "",
        state: resolvedCompany.state || "",
        country: resolvedCompany.country || "India",
        gstin: String(resolvedCompany.gstin || "").trim(),
      },
      consignorName: String(resolvedCompany.companyName || "").trim(),
      consignorPhone: String(owner?.mobile_number || "").trim(),
      consignorContacts,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = getCompanyOperationalContext;