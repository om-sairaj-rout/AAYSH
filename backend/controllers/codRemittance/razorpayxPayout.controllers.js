const crypto = require("crypto");
const mongoose = require("mongoose");
const CodSettlement = require("../../models/codSettlement.model");
const ClientRemittance = require("../../models/clientRemittance.model");
const CompanyBankAccount = require("../../models/companyBankAccount.model");
const { assertAdminCodAccess } = require("./helpers");
const { roundMoney } = require("../../services/codRemittance/syncCodSettlements");
const { generateClientRemittanceId } = require("../../services/codRemittance/codRemittanceIds");
const { logCodRemittanceAudit } = require("../../services/codRemittance/codRemittanceAudit");
const { maskAccountNumber } = require("../../services/codRemittance/bankAccountMask");
const {
  isSettlementEligibleForPayout,
  groupSettlementsByCompany,
} = require("../../services/codRemittance/payoutEligibility");
const {
  assertRazorpayXPayoutAllowed,
  getRazorpayXCredentials,
  isRazorpayXConfigured,
  isRazorpayXEnabled,
  isRazorpayXLive,
} = require("../../config/razorpayXConfig");
const { ensureRazorpayXFundAccountForBank } = require("../../services/razorpayX/ensureRazorpayXBeneficiary");
const { razorpayXRequest } = require("../../services/razorpayX/razorpayXHttp");
const { applyRazorpayXPayoutStatus } = require("../../services/razorpayX/applyRazorpayXPayoutStatus");
const {
  hydrateCodSettlementsWithLiveShipping,
} = require("../../services/codRemittance/hydrateCodSettlementShipping");
const {
  RAZORPAYX_COD_PAYOUT_NARRATION,
} = require("../../services/razorpayX/razorpayXPayoutNarration");
const {
  isBankEligibleForCodPayout,
  getBankPayoutEligibilityReason,
} = require("../../services/codRemittance/bankAccountPayoutEligibility");
const {
  getRazorpayXBalance,
  assertSufficientRazorpayXBalance,
  clearRazorpayXBalanceCache,
} = require("../../services/razorpayX/razorpayXBalance");
const {
  loadActivePayoutBank,
  buildPayoutBankSeal,
  assertPayoutBankSealMatches,
} = require("../../services/codRemittance/companyBankAccounts");
const {
  assertSettlementSafeForNewPayment,
} = require("../../services/codRemittance/settlementRemittanceSafety");

const PAYOUT_MODES = new Set(["NEFT", "IMPS", "RTGS", "UPI"]);

const loadAndValidateSettlements = async (settlementIds) => {
  const ids = [...new Set(settlementIds.map((id) => String(id)))];
  const settlements = await CodSettlement.find({ _id: { $in: ids } }).lean();
  if (settlements.length !== ids.length) {
    const err = new Error("Invalid settlement selection");
    err.code = "INVALID_SELECTION";
    throw err;
  }
  return hydrateCodSettlementsWithLiveShipping(settlements);
};

const previewRazorpayxBulkPayout = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { settlementIds } = req.body;
    if (!Array.isArray(settlementIds) || !settlementIds.length) {
      return res.status(400).json({ success: false, message: "Select at least one order" });
    }

    const settlements = await loadAndValidateSettlements(settlementIds);
    const companyGroups = groupSettlementsByCompany(settlements);

    const previews = [];
    for (const group of companyGroups) {
      const bank = await loadActivePayoutBank(group.companyID).lean();
      const bankReady = Boolean(bank?.isActive && isBankEligibleForCodPayout(bank));
      const bankBlockReason = bankReady
        ? ""
        : getBankPayoutEligibilityReason(bank).reason ||
          "No active payout bank account configured for this company.";

      const orders = group.settlements.map((s) => {
        const eligibility = isSettlementEligibleForPayout(s, {
          bankVerified: bankReady,
          bankVerificationStatus: bank?.verificationStatus || "missing",
          bankPayoutBlockReason: bankBlockReason,
        });
        return {
          _id: s._id,
          externalOrderId: s.externalOrderId,
          awbNumber: s.awbNumber,
          codAmount: s.codAmount,
          eligible: eligibility.eligible,
          ineligibleReason: eligibility.reason,
        };
      });

      previews.push({
        companyID: group.companyID,
        companyName: group.companyName,
        shipmentCount: group.settlements.length,
        totalPayableAmount: roundMoney(group.totalPayableAmount),
        bank: bank
          ? {
              accountHolderName: bank.accountHolderName,
              bankName: bank.bankName,
              accountNumberMasked: maskAccountNumber(bank.accountNumber),
              ifscCode: bank.ifscCode,
              accountType: bank.accountType,
              verificationStatus: bank.verificationStatus,
              verificationDisplayLabel: bank.verificationStatus,
              razorpayXValidationStatus: bank.razorpayXValidationStatus,
              isActive: bank.isActive,
              bankAccountId: String(bank._id),
            }
          : null,
        payoutBankSeal: bank ? buildPayoutBankSeal(bank) : null,
        orders,
        allEligible: orders.every((o) => o.eligible),
      });
    }

    const eligibleCount = previews.reduce(
      (sum, p) => sum + p.orders.filter((o) => o.eligible).length,
      0
    );

    const eligiblePayoutTotal = roundMoney(
      previews.reduce(
        (sum, p) =>
          sum +
          (p.orders || [])
            .filter((o) => o.eligible)
            .reduce((s, o) => s + Number(o.codAmount || 0), 0),
        0
      )
    );

    let razorpayXBalance = null;
    let insufficientBalance = false;
  if (isRazorpayXEnabled() && isRazorpayXConfigured()) {
      try {
        razorpayXBalance = await getRazorpayXBalance({ refresh: false });
        insufficientBalance =
          eligiblePayoutTotal > 0 &&
          Number(razorpayXBalance.availableAmountInr) < eligiblePayoutTotal;
      } catch (error) {
        razorpayXBalance = {
          error: true,
          message: error.message,
        };
      }
    }

    return res.json({
      success: true,
      razorpayXConfigured: isRazorpayXConfigured(),
      razorpayXTestMode: isRazorpayXEnabled() && isRazorpayXConfigured() && !isRazorpayXLive(),
      razorpayXBalance,
      eligiblePayoutTotal,
      insufficientBalance,
      summary: {
        selectedOrders: settlementIds.length,
        selectedCompanies: previews.length,
        eligibleOrders: eligibleCount,
        totalSelectedAmount: roundMoney(
          settlements.reduce((sum, s) => sum + Number(s.codAmount || 0), 0)
        ),
      },
      companyGroups: previews,
      supportedModes: ["IMPS", "NEFT", "RTGS"],
    });
  } catch (error) {
    return res.status(error.code === "INVALID_SELECTION" ? 400 : 500).json({
      success: false,
      message: error.message,
    });
  }
};

const initiateCompanyPayout = async ({
  companyID,
  settlementIds,
  payoutMode,
  remarks,
  userId,
  payoutBankSeal,
}) => {
  assertRazorpayXPayoutAllowed();
  const mode = String(payoutMode || "IMPS").toUpperCase();
  if (!PAYOUT_MODES.has(mode)) {
    const err = new Error("Invalid payout mode");
    err.code = "INVALID_MODE";
    throw err;
  }

  const session = await mongoose.startSession();
  session.startTransaction();
  let remittance;
  let settlementMongoIds;
  try {
    const settlements = await CodSettlement.find({
      _id: { $in: settlementIds },
      companyID,
      courierSettlementStatus: "verified",
      clientRemittanceStatus: "ready_for_payout",
      lockedForPayout: false,
    }).session(session);

    if (settlements.length !== settlementIds.length) {
      throw Object.assign(new Error("Selection no longer eligible for payout"), {
        code: "CONFLICT",
      });
    }

    const bank = await loadActivePayoutBank(companyID).session(session);
    if (!bank || !bank.isActive || !isBankEligibleForCodPayout(bank)) {
      throw Object.assign(
        new Error(
          getBankPayoutEligibilityReason(bank).reason ||
            "Active validated and admin-approved beneficiary account required"
        ),
        { code: "BANK_REQUIRED" }
      );
    }
    try {
      assertPayoutBankSealMatches(payoutBankSeal, bank);
    } catch (sealError) {
      throw Object.assign(sealError, { code: sealError.code || "PAYOUT_BANK_CHANGED" });
    }

    const settlementsFresh = await hydrateCodSettlementsWithLiveShipping(
      settlements.map((s) => s.toObject())
    );
    const ineligibleShip = settlementsFresh.filter(
      (s) =>
        !isSettlementEligibleForPayout(s, {
          bankVerified: true,
          bankVerificationStatus: "verified",
          bankPayoutBlockReason: "",
        }).eligible
    );
    if (ineligibleShip.length) {
      throw Object.assign(
        new Error("One or more orders are not eligible for payout (shipment or settlement state)"),
        { code: "CONFLICT", awbs: ineligibleShip.map((s) => s.awbNumber) }
      );
    }

    for (const settlementDoc of settlements) {
      await assertSettlementSafeForNewPayment(settlementDoc.toObject(), { session });
    }

    settlementMongoIds = settlements.map((s) => s._id);
    const lock = await CodSettlement.updateMany(
      {
        _id: { $in: settlementMongoIds },
        clientRemittanceStatus: "ready_for_payout",
        lockedForPayout: false,
      },
      { $set: { lockedForPayout: true, clientRemittanceStatus: "processing" } }
    ).session(session);
    if (lock.modifiedCount !== settlementMongoIds.length) {
      throw Object.assign(new Error("Concurrent payout detected"), { code: "CONFLICT" });
    }

    const totalPayableAmount = roundMoney(
      settlements.reduce((sum, s) => sum + Number(s.codAmount || 0), 0)
    );
    const remittanceId = await generateClientRemittanceId();
    const idempotencyKey = `cod-remit-${remittanceId}`;

    const created = await ClientRemittance.create(
      [
        {
          remittanceId,
          companyID,
          companyName: settlements[0].companyName || "",
          codSettlementIds: settlementMongoIds,
          shipmentCount: settlements.length,
          totalPayableAmount,
          status: "processing",
          paymentMethod: "razorpayx_payout",
          razorpayXPayoutMode: mode,
          idempotencyKey,
          remarks: String(remarks || "").trim(),
          companyBankAccountId: bank._id,
          beneficiarySnapshot: {
            companyBankAccountId: String(bank._id),
            accountHolderName: bank.accountHolderName,
            bankName: bank.bankName,
            accountNumberMasked: maskAccountNumber(bank.accountNumber),
            ifscCode: bank.ifscCode,
            accountType: bank.accountType,
          },
          createdBy: userId,
          razorpayXStatus: "created",
        },
      ],
      { session }
    );
    remittance = created[0];
    await session.commitTransaction();
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }

  await CodSettlement.updateMany(
    { _id: { $in: settlementMongoIds } },
    { $set: { clientRemittanceId: remittance._id } }
  );

  let fundAccountId;
  try {
    const bankForPayout = await CompanyBankAccount.findById(remittance.companyBankAccountId);
    assertPayoutBankSealMatches(payoutBankSeal, bankForPayout);
    if (
      !bankForPayout ||
      !bankForPayout.isActive ||
      !isBankEligibleForCodPayout(bankForPayout)
    ) {
      throw Object.assign(new Error("Bank account is no longer eligible for payout"), {
        code: "BANK_REQUIRED",
      });
    }
    const ensured = await ensureRazorpayXFundAccountForBank(bankForPayout, {
      companyName: remittance.companyName,
    });
    fundAccountId = ensured.fundAccountId;
    await ClientRemittance.updateOne(
      { _id: remittance._id },
      {
        $set: {
          razorpayXFundAccountIdAtPayout: fundAccountId,
        },
      }
    );
  } catch (error) {
    await rollbackLockedPayout(remittance, settlementMongoIds, error.message);
    throw error;
  }

  const { accountNumber } = getRazorpayXCredentials();
  const amountPaise = Math.round(Number(remittance.totalPayableAmount) * 100);
  const payoutRes = await razorpayXRequest({
    method: "POST",
    path: "/payouts",
    headers: {
      "X-Payout-Idempotency-Key": remittance.idempotencyKey,
    },
    data: {
      account_number: accountNumber,
      fund_account_id: fundAccountId,
      amount: amountPaise,
      currency: "INR",
      mode,
      purpose: "payout",
      queue_if_low_balance: true,
      reference_id: remittance.remittanceId,
      narration: RAZORPAYX_COD_PAYOUT_NARRATION,
      notes: {
        remittanceId: remittance.remittanceId,
        companyID,
      },
    },
  });

  if (!payoutRes.ok && !payoutRes.data?.id) {
    const reason =
      payoutRes.data?.error?.description || payoutRes.error || "RazorpayX payout failed";
    clearRazorpayXBalanceCache();
    if (!payoutRes.uncertain) {
      await rollbackLockedPayout(remittance, settlementMongoIds, reason);
    }
    const err = new Error(reason);
    const reasonNorm = String(reason).toLowerCase();
    if (
      reasonNorm.includes("insufficient") ||
      reasonNorm.includes("low balance") ||
      payoutRes.data?.error?.reason === "insufficient_balance"
    ) {
      err.code = "INSUFFICIENT_RAZORPAYX_BALANCE";
    } else {
      err.code = payoutRes.uncertain ? "PAYOUT_UNCERTAIN" : "PAYOUT_FAILED";
    }
    throw err;
  }

  const payout = payoutRes.data || {};
  await ClientRemittance.updateOne(
    { _id: remittance._id },
    {
      $set: {
        razorpayXPayoutId: payout.id || "",
        razorpayXStatus: payout.status || "processing",
      },
    }
  );

  const remittancePlain =
    typeof remittance.toObject === "function" ? remittance.toObject() : remittance;
  await applyRazorpayXPayoutStatus({
    remittance: { ...remittancePlain, codSettlementIds: settlementMongoIds },
    providerStatus: payout.status || "processing",
    utrNumber: payout.utr || "",
    failureReason: payout.failure_reason || "",
    performedBy: userId,
    source: "create_payout",
    rawPayload: payout,
  });

  clearRazorpayXBalanceCache();

  await logCodRemittanceAudit({
    action: "razorpayx_payout_initiated",
    entityType: "ClientRemittance",
    entityId: remittance._id,
    companyID,
    performedBy: userId,
    metadata: {
      remittanceId: remittance.remittanceId,
      razorpayXPayoutId: payout.id,
      amountPaise,
      mode,
    },
  });

  return {
    remittanceId: remittance.remittanceId,
    razorpayXPayoutId: payout.id,
    status: payout.status,
    companyID,
    shipmentCount: remittance.shipmentCount,
    totalPayableAmount: remittance.totalPayableAmount,
  };
};

const rollbackLockedPayout = async (remittance, settlementIds, reason) => {
  await ClientRemittance.updateOne(
    { _id: remittance._id },
    {
      $set: {
        status: "failed",
        razorpayXStatus: "failed",
        failureReason: String(reason || "").slice(0, 500),
      },
    }
  );
  await CodSettlement.updateMany(
    { _id: { $in: settlementIds } },
    {
      $set: {
        lockedForPayout: false,
        clientRemittanceStatus: "ready_for_payout",
      },
      $unset: { clientRemittanceId: "" },
    }
  );
};

const initiateRazorpayxBulkPayout = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { settlementIds, payoutMode, remarks, payoutBankSeals } = req.body;
    if (!Array.isArray(settlementIds) || !settlementIds.length) {
      return res.status(400).json({ success: false, message: "Select at least one order" });
    }

    const settlements = await loadAndValidateSettlements(settlementIds);
    const groups = groupSettlementsByCompany(settlements);
    const results = [];
    const errors = [];

    let totalEligibleAmount = 0;
    for (const group of groups) {
      const bank = await loadActivePayoutBank(group.companyID).lean();
      const bankReady = Boolean(bank?.isActive && isBankEligibleForCodPayout(bank));
      const bankBlockReason = bankReady
        ? ""
        : getBankPayoutEligibilityReason(bank).reason ||
          "No active payout bank account configured.";
      const ineligible = group.settlements.filter(
        (s) =>
          !isSettlementEligibleForPayout(s, {
            bankVerified: bankReady,
            bankVerificationStatus: bank?.verificationStatus || "missing",
            bankPayoutBlockReason: bankBlockReason,
          }).eligible
      );
      if (!ineligible.length) {
        totalEligibleAmount += group.settlements.reduce(
          (sum, s) => sum + Number(s.codAmount || 0),
          0
        );
      }
    }

    if (totalEligibleAmount > 0) {
      try {
        await assertSufficientRazorpayXBalance(roundMoney(totalEligibleAmount), { refresh: true });
      } catch (error) {
        return res.status(402).json({
          success: false,
          message: error.message,
          code: error.code || "INSUFFICIENT_RAZORPAYX_BALANCE",
          balance: error.balance || null,
        });
      }
    }

    for (const group of groups) {
      const bank = await loadActivePayoutBank(group.companyID).lean();
      const bankReady = Boolean(bank?.isActive && isBankEligibleForCodPayout(bank));
      const bankBlockReason = bankReady
        ? ""
        : getBankPayoutEligibilityReason(bank).reason ||
          "No active payout bank account configured.";
      const ineligible = group.settlements.filter(
        (s) =>
          !isSettlementEligibleForPayout(s, {
            bankVerified: bankReady,
            bankVerificationStatus: bank?.verificationStatus || "missing",
            bankPayoutBlockReason: bankBlockReason,
          }).eligible
      );
      if (ineligible.length) {
        errors.push({
          companyID: group.companyID,
          message: "One or more orders are ineligible",
          awbs: ineligible.map((s) => s.awbNumber),
        });
        continue;
      }
      try {
        const result = await initiateCompanyPayout({
          companyID: group.companyID,
          settlementIds: group.settlements.map((s) => String(s._id)),
          payoutMode,
          remarks,
          userId: req.user.id,
          payoutBankSeal: payoutBankSeals?.[group.companyID] || null,
        });
        results.push(result);
      } catch (error) {
        errors.push({
          companyID: group.companyID,
          message: error.message,
        });
      }
    }

    if (!results.length) {
      return res.status(400).json({
        success: false,
        message: "No payouts were initiated",
        errors,
      });
    }

    return res.status(201).json({
      success: true,
      results,
      errors,
      partial: errors.length > 0,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const refreshRazorpayxPayoutStatus = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "write")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    const { remittanceId } = req.params;
    const remittance = await ClientRemittance.findOne({
      $or: [{ remittanceId }, { _id: remittanceId }],
      paymentMethod: "razorpayx_payout",
    });
    if (!remittance) {
      return res.status(404).json({ success: false, message: "Remittance not found" });
    }
    if (!remittance.razorpayXPayoutId) {
      return res.status(400).json({ success: false, message: "No RazorpayX payout ID on record" });
    }

    const payoutRes = await razorpayXRequest({
      method: "GET",
      path: `/payouts/${remittance.razorpayXPayoutId}`,
    });
    if (!payoutRes.ok) {
      return res.status(502).json({
        success: false,
        message: payoutRes.data?.error?.description || "Unable to fetch payout status",
      });
    }

    const payout = payoutRes.data || {};
    const applied = await applyRazorpayXPayoutStatus({
      remittance,
      providerStatus: payout.status,
      utrNumber: payout.utr || "",
      failureReason: payout.failure_reason || "",
      paymentDate: payout.created_at ? new Date(payout.created_at * 1000) : null,
      performedBy: req.user.id,
      source: "fetch_payout",
      rawPayload: payout,
    });

    return res.json({ success: true, applied, payoutStatus: payout.status });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  previewRazorpayxBulkPayout,
  initiateRazorpayxBulkPayout,
  refreshRazorpayxPayoutStatus,
};