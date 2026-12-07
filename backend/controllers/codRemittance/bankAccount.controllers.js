const CompanyBankAccount = require("../../models/companyBankAccount.model");
const {
  maskAccountNumber,
  sanitizeBankPayload,
} = require("../../services/codRemittance/bankAccountMask");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const {
  assertAdminCodAccess,
  assertUserCodAccess,
  canViewAllCompanies,
} = require("./helpers");

const mapBankForUser = (doc) => {
  if (!doc) return null;
  return {
    companyID: doc.companyID,
    accountHolderName: doc.accountHolderName,
    bankName: doc.bankName,
    accountNumberMasked: maskAccountNumber(doc.accountNumber),
    ifscCode: doc.ifscCode,
    accountType: doc.accountType,
    verificationStatus: doc.verificationStatus,
    verificationRemarks: doc.verificationRemarks || "",
    verifiedAt: doc.verifiedAt,
    submittedAt: doc.submittedAt,
    updatedAt: doc.updatedAt,
  };
};

const mapBankForAdmin = (doc) => ({
  ...mapBankForUser(doc),
  accountNumber: doc.accountNumber,
});

const getCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const doc = await CompanyBankAccount.findOne({ companyID }).lean();
    return res.json({ success: true, bank: mapBankForUser(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const submitCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const payload = sanitizeBankPayload(req.body);
    if (
      !payload.accountHolderName ||
      !payload.bankName ||
      !payload.accountNumber ||
      !payload.ifscCode
    ) {
      return res.status(400).json({ success: false, message: "All bank fields are required" });
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(payload.ifscCode)) {
      return res.status(400).json({ success: false, message: "Invalid IFSC code" });
    }

    const existing = await CompanyBankAccount.findOne({ companyID });
    const changed =
      !existing ||
      existing.accountNumber !== payload.accountNumber ||
      existing.ifscCode !== payload.ifscCode ||
      existing.accountHolderName !== payload.accountHolderName ||
      existing.bankName !== payload.bankName ||
      existing.accountType !== payload.accountType;

    const doc = await CompanyBankAccount.findOneAndUpdate(
      { companyID },
      {
        $set: {
          ...payload,
          verificationStatus: changed ? "pending" : existing.verificationStatus,
          verificationRemarks: changed ? "" : existing?.verificationRemarks || "",
          verifiedBy: changed ? null : existing?.verifiedBy || null,
          verifiedAt: changed ? null : existing?.verifiedAt || null,
          submittedBy: req.user.id,
          submittedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    );

    await logCodRemittanceAudit({
      action: changed ? "bank_details_submitted" : "bank_details_unchanged_resubmit",
      entityType: "CompanyBankAccount",
      entityId: doc._id,
      companyID,
      performedBy: req.user.id,
    });

    return res.json({ success: true, bank: mapBankForUser(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const listBankAccountsAdmin = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const filter = {};
    if (req.query.status) filter.verificationStatus = req.query.status;
    const rows = await CompanyBankAccount.find(filter).sort({ updatedAt: -1 }).lean();
    return res.json({
      success: true,
      data: rows.map(mapBankForAdmin),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const verifyCompanyBankAccount = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { companyID } = req.params;
    const { verificationStatus, verificationRemarks } = req.body;
    if (!["verified", "rejected"].includes(verificationStatus)) {
      return res.status(400).json({ success: false, message: "Invalid verification status" });
    }
    const doc = await CompanyBankAccount.findOneAndUpdate(
      { companyID },
      {
        $set: {
          verificationStatus,
          verificationRemarks: String(verificationRemarks || "").trim(),
          verifiedBy: req.user.id,
          verifiedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!doc) {
      return res.status(404).json({ success: false, message: "Bank record not found" });
    }
    await logCodRemittanceAudit({
      action: `bank_details_${verificationStatus}`,
      entityType: "CompanyBankAccount",
      entityId: doc._id,
      companyID,
      performedBy: req.user.id,
    });
    return res.json({ success: true, bank: mapBankForAdmin(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getCompanyBankAccountForAdmin = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const doc = await CompanyBankAccount.findOne({
      companyID: req.params.companyID,
    }).lean();
    return res.json({ success: true, bank: mapBankForAdmin(doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getCompanyBankAccount,
  submitCompanyBankAccount,
  listBankAccountsAdmin,
  verifyCompanyBankAccount,
  getCompanyBankAccountForAdmin,
};