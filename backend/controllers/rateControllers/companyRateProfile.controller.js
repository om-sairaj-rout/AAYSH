const Company = require("../../models/company.model");
const CompanyRateProfile = require("../../models/companyRateProfile.model");
const {
  normalizeCompanyID,
  getCompanyRateProfile,
  DEFAULT_PROFILE,
} = require("../../utils/resolveCompanyRateSlabs");
const { parseRovPercentValue } = require("../../utils/companyRateProfileRov");
const { parseCodChargeValue } = require("../../utils/companyRateProfileCod");

const getCompanyRateProfileController = async (req, res) => {
  try {
    const companyID = normalizeCompanyID(req.params.companyID);
    if (!companyID) {
      return res.status(400).json({ success: false, message: "Company ID is required." });
    }

    const company = await Company.findOne({ companyID }).select("companyID companyName").lean();
    if (!company) {
      return res.status(404).json({ success: false, message: "Company not found." });
    }

    const profile = await getCompanyRateProfile(companyID);
    return res.status(200).json({ success: true, data: { company, profile } });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateCompanyRateProfileController = async (req, res) => {
  try {
    const companyID = normalizeCompanyID(req.params.companyID);
    if (!companyID) {
      return res.status(400).json({ success: false, message: "Company ID is required." });
    }

    const company = await Company.findOne({ companyID }).lean();
    if (!company) {
      return res.status(404).json({ success: false, message: "Company not found." });
    }

    const {
      rovPercent: rovPercentRaw,
      rovIncluded,
      docChargeBelow3kg = 0,
      docChargeAbove3kg = 0,
      docChargePrime = 0,
      fuelSurchargePercent = 0,
      codCharge: codChargeRaw,
    } = req.body;

    let rovPercent = 0;
    if (rovPercentRaw !== undefined && rovPercentRaw !== null && rovPercentRaw !== "") {
      const parsed = parseRovPercentValue(rovPercentRaw);
      if (parsed === null) {
        return res.status(400).json({
          success: false,
          message: "ROV (%) must be a number between 0 and 100.",
        });
      }
      rovPercent = parsed;
    } else if (rovIncluded !== undefined) {
      rovPercent = Boolean(rovIncluded) ? 0.3 : 0;
    }

    const parsedCodCharge = parseCodChargeValue(codChargeRaw);
    if (parsedCodCharge === null) {
      return res.status(400).json({
        success: false,
        message: "COD Charge (₹) must be a non-negative number.",
      });
    }

    const codCharge =
      parsedCodCharge === undefined
        ? (await getCompanyRateProfile(companyID)).codCharge
        : parsedCodCharge;

    const doc = await CompanyRateProfile.findOneAndUpdate(
      { companyID },
      {
        companyID,
        rovPercent,
        rovIncluded: rovPercent > 0,
        docChargeBelow3kg: Math.max(0, Number(docChargeBelow3kg) || 0),
        docChargeAbove3kg: Math.max(0, Number(docChargeAbove3kg) || 0),
        docChargePrime: Math.max(0, Number(docChargePrime) || 0),
        fuelSurchargePercent: Math.max(0, Number(fuelSurchargePercent) || 0),
        codCharge,
        updatedBy: req.user.id,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    return res.status(200).json({
      success: true,
      message: "Company rate profile updated",
      data: {
        profile: await getCompanyRateProfile(companyID),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getCompanyRateProfileController,
  updateCompanyRateProfileController,
  DEFAULT_PROFILE,
};
