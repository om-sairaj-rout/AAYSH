const mongoose = require("mongoose");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const { beneficiaryFingerprint } = require("../razorpayX/ensureRazorpayXBeneficiary");
const {
  isBankEligibleForCodPayout,
  isBankEligibleForActivation,
  getBankPayoutEligibilityReason,
} = require("./bankAccountPayoutEligibility");
const { mergeNotDeleted } = require("./bankAccountDeletion");

const normalizeAccountNumber = (value) => String(value || "").trim();
const normalizeIfsc = (value) => String(value || "").trim().toUpperCase();

const buildPayoutBankSeal = (bank) => {
  if (!bank?._id) return null;
  return {
    bankAccountId: String(bank._id),
    fingerprint: beneficiaryFingerprint(bank),
    isActive: Boolean(bank.isActive),
    updatedAtMs: bank.updatedAt ? new Date(bank.updatedAt).getTime() : 0,
  };
};

const assertPayoutBankSealMatches = (expectedSeal, bank) => {
  if (!expectedSeal?.bankAccountId) {
    const err = new Error("Payout preview is outdated. Refresh preview and try again.");
    err.code = "PAYOUT_BANK_STALE";
    throw err;
  }
  if (!bank) {
    const err = new Error("No active bank account configured for payout.");
    err.code = "BANK_REQUIRED";
    throw err;
  }
  const current = buildPayoutBankSeal(bank);
  if (
    expectedSeal.bankAccountId !== current.bankAccountId ||
    expectedSeal.fingerprint !== current.fingerprint
  ) {
    const err = new Error(
      "Active bank account changed after preview. Refresh payout preview and confirm again."
    );
    err.code = "PAYOUT_BANK_CHANGED";
    throw err;
  }
  if (!bank.isActive || !isBankEligibleForCodPayout(bank)) {
    const err = new Error(
      getBankPayoutEligibilityReason(bank).reason || "Active bank account is not payout-eligible."
    );
    err.code = "BANK_REQUIRED";
    throw err;
  }
};

const loadActivePayoutBank = async (companyID, { session } = {}) => {
  const q = CompanyBankAccount.findOne(mergeNotDeleted({ companyID, isActive: true }));
  if (session) q.session(session);
  return q;
};

const loadBankForCompany = async (bankAccountId, companyID, { session } = {}) => {
  const q = CompanyBankAccount.findOne(
    mergeNotDeleted({
      _id: bankAccountId,
      companyID,
    })
  );
  if (session) q.session(session);
  return q;
};

const findDuplicateBankAccount = async (companyID, accountNumber, ifscCode, excludeId) => {
  const filter = mergeNotDeleted({
    companyID,
    accountNumber: normalizeAccountNumber(accountNumber),
    ifscCode: normalizeIfsc(ifscCode),
  });
  if (excludeId) filter._id = { $ne: excludeId };
  return CompanyBankAccount.findOne(filter).lean();
};

const setActiveBankAccountForCompany = async (companyID, bankAccountId, { session: externalSession } = {}) => {
  const run = async (session) => {
    const bank = await CompanyBankAccount.findOne(
      mergeNotDeleted({
        _id: bankAccountId,
        companyID,
      })
    ).session(session);
    if (!bank) {
      const err = new Error("Bank account not found.");
      err.code = "BANK_NOT_FOUND";
      throw err;
    }
    if (!isBankEligibleForActivation(bank)) {
      const err = new Error(
        getBankPayoutEligibilityReason(bank).reason ||
          "Only verified and admin-approved accounts can be activated."
      );
      err.code = "BANK_NOT_ACTIVATABLE";
      throw err;
    }
    await CompanyBankAccount.updateMany(
      mergeNotDeleted({ companyID, isActive: true, _id: { $ne: bank._id } }),
      { $set: { isActive: false } },
      { session }
    );
    bank.isActive = true;
    await bank.save({ session });
    return bank;
  };

  if (externalSession) return run(externalSession);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const bank = await run(session);
    await session.commitTransaction();
    return bank;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const loadPayoutBankByCompany = async (companyIDs) => {
  const ids = [...new Set(companyIDs.filter(Boolean))];
  const activeByCompany = new Map();
  if (!ids.length) return activeByCompany;
  const rows = await CompanyBankAccount.find(
    mergeNotDeleted({
      companyID: { $in: ids },
      isActive: true,
    })
  ).lean();
  for (const row of rows) {
    activeByCompany.set(row.companyID, row);
  }
  return activeByCompany;
};

module.exports = {
  normalizeAccountNumber,
  normalizeIfsc,
  buildPayoutBankSeal,
  assertPayoutBankSealMatches,
  loadActivePayoutBank,
  loadBankForCompany,
  findDuplicateBankAccount,
  setActiveBankAccountForCompany,
  loadPayoutBankByCompany,
};