const mongoose = require("mongoose");
const ClientRemittance = require("../../models/clientRemittance.model");
const CompanyBankAccount = require("../../models/companyBankAccount.model");

const UNCERTAIN_RAZORPAYX_STATUSES = [
  "pending",
  "queued",
  "processing",
  "created",
  "scheduled",
  "initiated",
];

/** Listed bank accounts exclude soft-deleted rows. */
const notDeletedBankFilter = () => ({ isDeleted: { $ne: true } });

const mergeNotDeleted = (filter = {}) => ({ ...filter, ...notDeletedBankFilter() });

const isRemittanceUnresolvedForBankDeletion = (doc) => {
  if (!doc) return false;
  if (doc.status === "processing") return true;
  const rx = String(doc.razorpayXStatus || "").toLowerCase();
  if (doc.paymentMethod === "razorpayx_payout" && UNCERTAIN_RAZORPAYX_STATUSES.includes(rx)) {
    return true;
  }
  return false;
};

const buildUnresolvedPayoutQuery = (bankAccountId) => ({
  companyBankAccountId: bankAccountId,
  $or: [
    { status: "processing" },
    {
      paymentMethod: "razorpayx_payout",
      razorpayXStatus: { $in: UNCERTAIN_RAZORPAYX_STATUSES },
    },
  ],
});

const hasUnresolvedPayoutForBankAccount = async (bankAccountId, { session } = {}) => {
  const q = ClientRemittance.exists(buildUnresolvedPayoutQuery(bankAccountId));
  if (session) q.session(session);
  return Boolean(await q);
};

const loadBankAccountIdsWithUnresolvedPayouts = async (bankAccountIds) => {
  const ids = bankAccountIds.filter(Boolean);
  if (!ids.length) return new Set();
  const rows = await ClientRemittance.find({
    companyBankAccountId: { $in: ids },
    $or: [
      { status: "processing" },
      {
        paymentMethod: "razorpayx_payout",
        razorpayXStatus: { $in: UNCERTAIN_RAZORPAYX_STATUSES },
      },
    ],
  })
    .select("companyBankAccountId")
    .lean();
  return new Set(rows.map((r) => String(r.companyBankAccountId)));
};

const buildBankDeleteEligibility = (bank, unresolvedPayout) => {
  if (!bank || bank.isDeleted) {
    return { canDelete: false, deleteBlockReason: "Bank account not found." };
  }
  if (unresolvedPayout) {
    return {
      canDelete: false,
      deleteBlockReason:
        "This account is linked to a payout that is still in progress or unresolved.",
      canDeactivate: false,
      deactivateBlockReason: "Cannot deactivate while a payout is in progress on this account.",
    };
  }
  if (bank.isActive) {
    return {
      canDelete: false,
      deleteBlockReason: "Deactivate this account before deleting it.",
      canDeactivate: true,
      deactivateBlockReason: "",
    };
  }
  return {
    canDelete: true,
    deleteBlockReason: "",
    canDeactivate: false,
    deactivateBlockReason: "",
  };
};

const softDeleteBankAccountForCompany = async (
  companyID,
  bankAccountId,
  performedBy,
  { session: externalSession } = {}
) => {
  const run = async (session) => {
    const bank = await CompanyBankAccount.findOne(
      mergeNotDeleted({ _id: bankAccountId, companyID })
    ).session(session);
    if (!bank) {
      const err = new Error("Bank account not found.");
      err.code = "BANK_NOT_FOUND";
      throw err;
    }
    if (bank.isActive) {
      const err = new Error("Deactivate the active account before deleting it.");
      err.code = "BANK_ACTIVE";
      throw err;
    }
    if (await hasUnresolvedPayoutForBankAccount(bank._id, { session })) {
      const err = new Error(
        "This account is linked to a payout that is still in progress or unresolved."
      );
      err.code = "BANK_PAYOUT_IN_FLIGHT";
      throw err;
    }

    const updated = await CompanyBankAccount.findOneAndUpdate(
      mergeNotDeleted({
        _id: bankAccountId,
        companyID,
        isActive: false,
      }),
      {
        $set: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: performedBy,
          isActive: false,
        },
      },
      { new: true, session }
    );
    if (!updated) {
      const err = new Error("Bank account could not be deleted. Refresh and try again.");
      err.code = "CONFLICT";
      throw err;
    }
    return updated;
  };

  if (externalSession) return run(externalSession);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const doc = await run(session);
    await session.commitTransaction();
    return doc;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

const deactivateBankAccountForCompany = async (
  companyID,
  bankAccountId,
  { session: externalSession } = {}
) => {
  const run = async (session) => {
    const bank = await CompanyBankAccount.findOne(
      mergeNotDeleted({ _id: bankAccountId, companyID })
    ).session(session);
    if (!bank) {
      const err = new Error("Bank account not found.");
      err.code = "BANK_NOT_FOUND";
      throw err;
    }
    if (!bank.isActive) {
      return bank;
    }
    if (await hasUnresolvedPayoutForBankAccount(bank._id, { session })) {
      const err = new Error(
        "Cannot deactivate while a payout is in progress on this account."
      );
      err.code = "BANK_PAYOUT_IN_FLIGHT";
      throw err;
    }
    bank.isActive = false;
    await bank.save({ session });
    return bank;
  };

  if (externalSession) return run(externalSession);
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const doc = await run(session);
    await session.commitTransaction();
    return doc;
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

module.exports = {
  notDeletedBankFilter,
  mergeNotDeleted,
  UNCERTAIN_RAZORPAYX_STATUSES,
  isRemittanceUnresolvedForBankDeletion,
  hasUnresolvedPayoutForBankAccount,
  loadBankAccountIdsWithUnresolvedPayouts,
  buildBankDeleteEligibility,
  softDeleteBankAccountForCompany,
  deactivateBankAccountForCompany,
};