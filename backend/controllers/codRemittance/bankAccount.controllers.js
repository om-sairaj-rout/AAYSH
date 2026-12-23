const mongoose = require("mongoose");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const {
  maskAccountNumber,
  sanitizeBankPayload,
} = require("../../services/codRemittance/bankAccountMask");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const { assertAdminCodAccess, assertUserCodAccess } = require("./helpers");
const {
  resolveBankVerificationDisplayStatus,
  resolveClientBankDisplayLabel,
  isBankValidationPassedForCurrentMode,
  isBankEligibleForCodPayout,
  isBankEligibleForActivation,
  getBankPayoutEligibilityReason,
  beneficiaryFingerprint,
} = require("../../services/codRemittance/bankAccountPayoutEligibility");
const {
  initiateFundAccountValidation,
  refreshFundAccountValidation,
  retryFundAccountValidation,
  VALIDATION_AMOUNT_PAISE,
} = require("../../services/razorpayX/razorpayXFundAccountValidation");
const { initiateSimulatedTestBankValidation } = require("../../services/razorpayX/razorpayXTestBankSimulation");
const { isRazorpayXLive, isRazorpayXTestBankSimulationEnabled } = require("../../config/razorpayXConfig");
const {
  findDuplicateBankAccount,
  loadBankForCompany,
  setActiveBankAccountForCompany,
  normalizeAccountNumber,
  normalizeIfsc,
} = require("../../services/codRemittance/companyBankAccounts");
const {
  mergeNotDeleted,
  loadBankAccountIdsWithUnresolvedPayouts,
  buildBankDeleteEligibility,
  softDeleteBankAccountForCompany,
  deactivateBankAccountForCompany,
} = require("../../services/codRemittance/bankAccountDeletion");

const validationFieldsForReset = {
  razorpayXValidationId: "",
  razorpayXValidationStatus: "not_started",
  razorpayXValidationMode: "",
  razorpayXValidatedAt: null,
  razorpayXValidationFailureReason: "",
  razorpayXRegisteredName: "",
  razorpayXNameMatchScore: "",
  razorpayXNameMatchResult: "",
  razorpayXValidationFingerprint: "",
  razorpayXValidationRequestedAt: null,
  razorpayXValidationRequestedBy: null,
  razorpayXValidationSource: "",
  razorpayXContactId: "",
  razorpayXFundAccountId: "",
  razorpayXBeneficiaryFingerprint: "",
};

const mapBankForUser = (doc, { unresolvedPayout = false } = {}) => {
  if (!doc) return null;
  const displayStatus = resolveBankVerificationDisplayStatus(doc);
  const eligibility = getBankPayoutEligibilityReason(doc);
  const actionEligibility = buildBankDeleteEligibility(doc, unresolvedPayout);
  let clientReason = "";
  if (displayStatus === "rejected" || displayStatus === "validation_failed") {
    clientReason = doc.verificationRemarks || doc.razorpayXValidationFailureReason || "";
  } else if (displayStatus === "name_mismatch") {
    clientReason =
      "The bank-registered beneficiary name does not closely match the name you submitted. Our team is reviewing it.";
  }
  return {
    _id: String(doc._id),
    companyID: doc.companyID,
    accountHolderName: doc.accountHolderName,
    bankName: doc.bankName,
    accountNumberMasked: maskAccountNumber(doc.accountNumber),
    ifscCode: doc.ifscCode,
    accountType: doc.accountType,
    isActive: Boolean(doc.isActive),
    verificationStatus: doc.verificationStatus,
    verificationDisplayStatus: displayStatus,
    verificationDisplayLabel: resolveClientBankDisplayLabel(displayStatus, doc),
    verificationRemarks: clientReason,
    verifiedAt: doc.verifiedAt,
    submittedAt: doc.submittedAt,
    updatedAt: doc.updatedAt,
    razorpayXValidationStatus: doc.razorpayXValidationStatus || "not_started",
    payReady: eligibility.status === "ready",
    canActivate: isBankEligibleForActivation(doc) && !doc.isActive,
    canDelete: actionEligibility.canDelete,
    deleteBlockReason: actionEligibility.deleteBlockReason,
    canDeactivate: Boolean(actionEligibility.canDeactivate),
    deactivateBlockReason: actionEligibility.deactivateBlockReason || "",
  };
};

const mapBankForAdmin = (doc) => {
  if (!doc) return null;
  const displayStatus = resolveBankVerificationDisplayStatus(doc);
  return {
    ...mapBankForUser(doc),
    accountNumber: doc.accountNumber,
    verificationRemarks: doc.verificationRemarks || "",
    razorpayXValidationId: doc.razorpayXValidationId || "",
    razorpayXValidationMode: doc.razorpayXValidationMode || "",
    razorpayXValidatedAt: doc.razorpayXValidatedAt,
    razorpayXValidationFailureReason: doc.razorpayXValidationFailureReason || "",
    razorpayXRegisteredName: doc.razorpayXRegisteredName || "",
    razorpayXNameMatchScore: doc.razorpayXNameMatchScore || "",
    razorpayXNameMatchResult: doc.razorpayXNameMatchResult || "",
    razorpayXValidationRequestedAt: doc.razorpayXValidationRequestedAt,
    razorpayXValidationSource: doc.razorpayXValidationSource || "",
    payoutEligibility: getBankPayoutEligibilityReason(doc),
    validationAmountPaise: VALIDATION_AMOUNT_PAISE,
    razorpayXLiveMode: isRazorpayXLive(),
    testBankSimulationEnabled: isRazorpayXTestBankSimulationEnabled(),
    nameMatchDisclaimer:
      "Name match scores and comparisons are advisory only and are not proof of beneficiary ownership.",
  };
};

const loadAdminBank = async (bankAccountId) => {
  if (!mongoose.isValidObjectId(bankAccountId)) return null;
  return CompanyBankAccount.findOne(mergeNotDeleted({ _id: bankAccountId }));
};

const listCompanyBankAccountsUser = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const rows = await CompanyBankAccount.find(mergeNotDeleted({ companyID }))
      .sort({ isActive: -1, updatedAt: -1 })
      .lean();
    const unresolvedIds = await loadBankAccountIdsWithUnresolvedPayouts(rows.map((r) => r._id));
    const accounts = rows.map((row) =>
      mapBankForUser(row, { unresolvedPayout: unresolvedIds.has(String(row._id)) })
    );
    const activeBank = accounts.find((a) => a.isActive) || null;
    return res.json({ success: true, accounts, activeBank, bank: activeBank });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getCompanyBankAccount = listCompanyBankAccountsUser;

const createCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const payload = sanitizeBankPayload(req.body);
    const confirmAccountNumber = normalizeAccountNumber(
      req.body.confirmAccountNumber || req.body.confirm_account_number
    );
    if (
      !payload.accountHolderName ||
      !payload.bankName ||
      !payload.accountNumber ||
      !payload.ifscCode
    ) {
      return res.status(400).json({ success: false, message: "All bank fields are required" });
    }
    if (payload.accountNumber !== confirmAccountNumber) {
      return res.status(400).json({ success: false, message: "Account numbers do not match" });
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(payload.ifscCode)) {
      return res.status(400).json({ success: false, message: "Invalid IFSC code" });
    }
    const dup = await findDuplicateBankAccount(
      companyID,
      payload.accountNumber,
      payload.ifscCode
    );
    if (dup) {
      return res.status(409).json({
        success: false,
        message: "This bank account is already registered for your company.",
      });
    }

    const doc = await CompanyBankAccount.create({
      ...payload,
      companyID,
      isActive: false,
      verificationStatus: "pending",
      submittedBy: req.user.id,
      submittedAt: new Date(),
    });

    await logCodRemittanceAudit({
      action: "bank_account_created",
      entityType: "CompanyBankAccount",
      entityId: doc._id,
      companyID,
      performedBy: req.user.id,
    });

    return res.status(201).json({ success: true, bank: mapBankForUser(doc.toObject()) });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "Duplicate bank account." });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

const submitCompanyBankAccount = createCompanyBankAccount;

const updateCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const { bankAccountId } = req.params;
    const existing = await loadBankForCompany(bankAccountId, companyID);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Bank account not found" });
    }

    const payload = sanitizeBankPayload(req.body);
    const newAccountNumber = payload.accountNumber
      ? normalizeAccountNumber(payload.accountNumber)
      : existing.accountNumber;
    const newIfsc = payload.ifscCode ? normalizeIfsc(payload.ifscCode) : existing.ifscCode;
    const newHolder = payload.accountHolderName?.trim() || existing.accountHolderName;
    const newBankName = payload.bankName?.trim() || existing.bankName;
    const newType = payload.accountType || existing.accountType;

    if (payload.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(newIfsc)) {
      return res.status(400).json({ success: false, message: "Invalid IFSC code" });
    }
    if (payload.accountNumber) {
      const confirm = normalizeAccountNumber(req.body.confirmAccountNumber || "");
      if (confirm && confirm !== newAccountNumber) {
        return res.status(400).json({ success: false, message: "Account numbers do not match" });
      }
    }

    const dup = await findDuplicateBankAccount(
      companyID,
      newAccountNumber,
      newIfsc,
      existing._id
    );
    if (dup) {
      return res.status(409).json({ success: false, message: "Duplicate bank account." });
    }

    const changed =
      newAccountNumber !== existing.accountNumber ||
      newIfsc !== existing.ifscCode ||
      newHolder !== existing.accountHolderName ||
      newBankName !== existing.bankName ||
      newType !== existing.accountType;

    const update = {
      accountHolderName: newHolder,
      bankName: newBankName,
      accountNumber: newAccountNumber,
      ifscCode: newIfsc,
      accountType: newType,
      submittedBy: req.user.id,
      submittedAt: new Date(),
    };

    if (changed) {
      Object.assign(update, {
        verificationStatus: "pending",
        verificationRemarks: "",
        verifiedBy: null,
        verifiedAt: null,
        isActive: false,
        ...validationFieldsForReset,
      });
    }

    const doc = await CompanyBankAccount.findOneAndUpdate(
      mergeNotDeleted({ _id: existing._id, companyID }),
      { $set: update },
      { new: true }
    );

    await logCodRemittanceAudit({
      action: changed ? "bank_account_updated" : "bank_account_unchanged_save",
      entityType: "CompanyBankAccount",
      entityId: doc._id,
      companyID,
      performedBy: req.user.id,
    });

    return res.json({ success: true, bank: mapBankForUser(doc.toObject()) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const activateCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const { bankAccountId } = req.params;
    const bank = await setActiveBankAccountForCompany(companyID, bankAccountId);
    await logCodRemittanceAudit({
      action: "bank_account_activated",
      entityType: "CompanyBankAccount",
      entityId: bank._id,
      companyID,
      performedBy: req.user.id,
    });
    const accounts = await CompanyBankAccount.find(mergeNotDeleted({ companyID })).lean();
    const unresolvedIds = await loadBankAccountIdsWithUnresolvedPayouts(
      accounts.map((a) => a._id)
    );
    return res.json({
      success: true,
      bank: mapBankForUser(bank.toObject()),
      accounts: accounts.map((row) =>
        mapBankForUser(row, { unresolvedPayout: unresolvedIds.has(String(row._id)) })
      ),
    });
  } catch (error) {
    const status =
      error.code === "BANK_NOT_ACTIVATABLE"
        ? 409
        : error.code === "BANK_NOT_FOUND"
          ? 404
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
};

const deactivateCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const { bankAccountId } = req.params;
    const bank = await deactivateBankAccountForCompany(companyID, bankAccountId);
    await logCodRemittanceAudit({
      action: "bank_account_deactivated",
      entityType: "CompanyBankAccount",
      entityId: bank._id,
      companyID,
      performedBy: req.user.id,
    });
    const accounts = await CompanyBankAccount.find(mergeNotDeleted({ companyID })).lean();
    const unresolvedIds = await loadBankAccountIdsWithUnresolvedPayouts(
      accounts.map((a) => a._id)
    );
    return res.json({
      success: true,
      bank: mapBankForUser(bank.toObject()),
      accounts: accounts.map((row) =>
        mapBankForUser(row, { unresolvedPayout: unresolvedIds.has(String(row._id)) })
      ),
    });
  } catch (error) {
    const status =
      error.code === "BANK_PAYOUT_IN_FLIGHT"
        ? 409
        : error.code === "BANK_NOT_FOUND"
          ? 404
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
};

const deleteCompanyBankAccount = async (req, res) => {
  try {
    if (!assertUserCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const companyID = req.user.companyID;
    const { bankAccountId } = req.params;
    const doc = await softDeleteBankAccountForCompany(
      companyID,
      bankAccountId,
      req.user.id
    );
    await logCodRemittanceAudit({
      action: "bank_account_deleted",
      entityType: "CompanyBankAccount",
      entityId: doc._id,
      companyID,
      performedBy: req.user.id,
    });
    const accounts = await CompanyBankAccount.find(mergeNotDeleted({ companyID })).lean();
    const unresolvedIds = await loadBankAccountIdsWithUnresolvedPayouts(
      accounts.map((a) => a._id)
    );
    return res.json({
      success: true,
      accounts: accounts.map((row) =>
        mapBankForUser(row, { unresolvedPayout: unresolvedIds.has(String(row._id)) })
      ),
    });
  } catch (error) {
    const status =
      error.code === "BANK_ACTIVE" || error.code === "BANK_PAYOUT_IN_FLIGHT" || error.code === "CONFLICT"
        ? 409
        : error.code === "BANK_NOT_FOUND"
          ? 404
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
};

const listBankAccountsAdmin = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const filter = {};
    if (req.query.status) filter.verificationStatus = req.query.status;
    if (req.query.companyId) filter.companyID = req.query.companyId;
    const rows = await CompanyBankAccount.find(mergeNotDeleted(filter))
      .sort({ companyID: 1, updatedAt: -1 })
      .lean();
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
    const bankAccountId = req.params.bankAccountId || req.params.companyID;
    const existing = await loadAdminBank(bankAccountId);
    if (!existing) {
      return res.status(404).json({ success: false, message: "Bank record not found" });
    }
    const { verificationStatus, verificationRemarks } = req.body;
    if (!["verified", "rejected"].includes(verificationStatus)) {
      return res.status(400).json({ success: false, message: "Invalid verification status" });
    }

    const remarks = String(verificationRemarks || "").trim();
    if (verificationStatus === "rejected" && !remarks) {
      return res.status(400).json({
        success: false,
        message: "A rejection reason is required.",
      });
    }

    if (verificationStatus === "verified") {
      if (existing.razorpayXValidationStatus === "failed") {
        return res.status(409).json({
          success: false,
          message: "Invalid bank accounts cannot be approved. Revalidate or update bank details.",
        });
      }
      if (!isBankValidationPassedForCurrentMode(existing)) {
        return res.status(409).json({
          success: false,
          message:
            "Approve only after successful RazorpayX bank validation for the current account details.",
        });
      }
      if (beneficiaryFingerprint(existing) !== existing.razorpayXValidationFingerprint) {
        return res.status(409).json({
          success: false,
          message: "Bank details changed since validation. Revalidate the account before approval.",
        });
      }
      if (existing.razorpayXValidationStatus === "name_mismatch" && !remarks) {
        return res.status(400).json({
          success: false,
          message: "Document the name mismatch review in verification remarks before approval.",
        });
      }
    }

    const doc = await CompanyBankAccount.findOneAndUpdate(
      mergeNotDeleted({ _id: existing._id }),
      {
        $set: {
          verificationStatus,
          verificationRemarks: remarks,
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
      companyID: doc.companyID,
      performedBy: req.user.id,
    });
    return res.json({ success: true, bank: mapBankForAdmin(doc.toObject()) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const initiateRazorpayXBankValidation = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const bankAccountId = req.params.bankAccountId || req.params.companyID;
    const bank = await loadAdminBank(bankAccountId);
    if (!bank) {
      return res.status(404).json({ success: false, message: "Bank record not found" });
    }
    const companyID = bank.companyID;

    let result;
    let validationChargeNote;
    if (!isRazorpayXLive()) {
      if (!isRazorpayXTestBankSimulationEnabled()) {
        return res.status(422).json({
          success: false,
          code: "TEST_SIMULATION_DISABLED",
          message:
            "Live RazorpayX bank validation is unavailable in test mode. Enable RAZORPAYX_TEST_BANK_SIMULATION=true to use test-only simulated verification.",
        });
      }
      const ack =
        req.body?.acknowledgeTestSimulation === true ||
        req.body?.acknowledgeTestOnly === true;
      if (!ack) {
        return res.status(400).json({
          success: false,
          code: "TEST_SIMULATION_ACK_REQUIRED",
          message:
            "Confirm test-only simulated verification (not bank-certified) before proceeding.",
        });
      }
      result = await initiateSimulatedTestBankValidation(bank, {
        requestedBy: req.user.id,
        acknowledgeTestOnly: true,
      });
      validationChargeNote =
        "Test-only simulated verification — no penny-drop. Admin approval still required. Not valid for live-mode payouts.";
    } else {
      result = await initiateFundAccountValidation(bank, {
        companyName: req.body?.companyName || companyID,
        requestedBy: req.user.id,
      });
      validationChargeNote = `RazorpayX may deduct up to ₹${(
        VALIDATION_AMOUNT_PAISE / 100
      ).toFixed(2)} (plus fees/GST) for penny-drop validation when applicable.`;
    }

    const fresh = await CompanyBankAccount.findById(bank._id).lean();
    await logCodRemittanceAudit({
      action: result.simulated
        ? result.reused
          ? "bank_test_simulation_reused"
          : "bank_test_simulation_initiated"
        : result.reused
          ? "bank_validation_reused"
          : "bank_validation_initiated",
      entityType: "CompanyBankAccount",
      entityId: fresh._id,
      companyID,
      performedBy: req.user.id,
      metadata: { validationId: result.validationId, simulated: Boolean(result.simulated) },
    });

    return res.json({
      success: true,
      result,
      bank: mapBankForAdmin(fresh),
      validationChargeNote,
    });
  } catch (error) {
    const status =
      error.code === "VALIDATION_IN_PROGRESS"
        ? 409
        : error.code === "RAZORPAYX_VALIDATION_LIVE_ONLY"
          ? 422
          : 502;
    return res.status(status).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
};

const refreshRazorpayXBankValidation = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const bankAccountId = req.params.bankAccountId || req.params.companyID;
    const bank = await loadAdminBank(bankAccountId);
    if (!bank) {
      return res.status(404).json({ success: false, message: "Bank record not found" });
    }

    if (bank.razorpayXValidationSource === "test_simulated") {
      return res.status(400).json({
        success: false,
        code: "TEST_SIMULATION_NO_REFRESH",
        message: "Test-only simulated verification has no RazorpayX status to refresh.",
      });
    }

    const retry = req.body?.retry === true || req.query.retry === "true";
    if (retry) {
      await retryFundAccountValidation(bank, {
        companyName: req.body?.companyName || bank.companyID,
        requestedBy: req.user.id,
      });
    } else {
      await refreshFundAccountValidation(bank);
    }

    const fresh = await CompanyBankAccount.findById(bank._id).lean();
    return res.json({ success: true, bank: mapBankForAdmin(fresh) });
  } catch (error) {
    return res.status(502).json({
      success: false,
      message: error.message,
      code: error.code,
    });
  }
};

const getCompanyBankAccountForAdmin = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const bankAccountId = req.params.bankAccountId || req.params.companyID;
    const doc = await loadAdminBank(bankAccountId);
    if (!doc && req.params.companyID) {
      const byCompany = await CompanyBankAccount.find(
        mergeNotDeleted({ companyID: req.params.companyID })
      ).lean();
      return res.json({ success: true, accounts: byCompany.map(mapBankForAdmin) });
    }
    return res.json({ success: true, bank: mapBankForAdmin(doc?.toObject?.() || doc) });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  getCompanyBankAccount,
  listCompanyBankAccountsUser,
  submitCompanyBankAccount,
  createCompanyBankAccount,
  updateCompanyBankAccount,
  activateCompanyBankAccount,
  deactivateCompanyBankAccount,
  deleteCompanyBankAccount,
  listBankAccountsAdmin,
  verifyCompanyBankAccount,
  getCompanyBankAccountForAdmin,
  initiateRazorpayXBankValidation,
  refreshRazorpayXBankValidation,
};