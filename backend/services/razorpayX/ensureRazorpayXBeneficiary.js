const crypto = require("crypto");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const { razorpayXRequest } = require("./razorpayXHttp");

const beneficiaryFingerprint = (bank) => {
  const raw = [
    String(bank.companyID || "").trim(),
    String(bank.accountNumber || "").trim(),
    String(bank.ifscCode || "").trim().toUpperCase(),
    String(bank.accountHolderName || "").trim(),
  ].join("|");
  return crypto.createHash("sha256").update(raw).digest("hex");
};

const createContact = async ({ companyID, companyName, bank }) => {
  const res = await razorpayXRequest({
    method: "POST",
    path: "/contacts",
    data: {
      name: bank.accountHolderName || companyName || companyID,
      email: "",
      contact: "",
      type: "vendor",
      reference_id: companyID,
      notes: { companyID },
    },
  });
  if (!res.ok) {
    const msg =
      res.data?.error?.description || res.error || "Failed to create RazorpayX contact";
    const err = new Error(msg);
    err.code = "RAZORPAYX_CONTACT_FAILED";
    throw err;
  }
  return res.data.id;
};

const createFundAccount = async ({ contactId, bank }) => {
  const res = await razorpayXRequest({
    method: "POST",
    path: "/fund_accounts",
    data: {
      contact_id: contactId,
      account_type: "bank_account",
      bank_account: {
        name: bank.accountHolderName,
        ifsc: bank.ifscCode,
        account_number: bank.accountNumber,
      },
    },
  });
  if (!res.ok) {
    const msg =
      res.data?.error?.description || res.error || "Failed to create RazorpayX fund account";
    const err = new Error(msg);
    err.code = "RAZORPAYX_FUND_ACCOUNT_FAILED";
    throw err;
  }
  return res.data.id;
};

const ensureRazorpayXFundAccountForBank = async (bankDoc, { companyName = "" } = {}) => {
  if (!bankDoc) {
    const err = new Error("Bank account not found.");
    err.code = "BANK_NOT_FOUND";
    throw err;
  }

  const fp = beneficiaryFingerprint(bankDoc);
  if (
    bankDoc.razorpayXFundAccountId &&
    bankDoc.razorpayXContactId &&
    bankDoc.razorpayXBeneficiaryFingerprint === fp
  ) {
    return {
      contactId: bankDoc.razorpayXContactId,
      fundAccountId: bankDoc.razorpayXFundAccountId,
      reused: true,
    };
  }

  let sharedContactId = "";
  if (bankDoc.razorpayXContactId) {
    sharedContactId = bankDoc.razorpayXContactId;
  } else {
    const sibling = await CompanyBankAccount.findOne({
      companyID: bankDoc.companyID,
      razorpayXContactId: { $ne: "" },
      isDeleted: { $ne: true },
    })
      .select("razorpayXContactId")
      .lean();
    sharedContactId = sibling?.razorpayXContactId || "";
  }

  const contactId =
    sharedContactId ||
    (await createContact({
      companyID: bankDoc.companyID,
      companyName,
      bank: bankDoc,
    }));

  const fundAccountId = await createFundAccount({ contactId, bank: bankDoc });

  await CompanyBankAccount.updateOne(
    { _id: bankDoc._id },
    {
      $set: {
        razorpayXContactId: contactId,
        razorpayXFundAccountId: fundAccountId,
        razorpayXBeneficiaryFingerprint: fp,
      },
    }
  );

  return { contactId, fundAccountId, reused: false };
};

module.exports = {
  beneficiaryFingerprint,
  ensureRazorpayXFundAccountForBank,
};