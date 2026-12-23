const crypto = require("crypto");
const {
  getRazorpayXCredentials,
  isRazorpayXWebhookSecretConfigured,
} = require("../../config/razorpayXConfig");
const ClientRemittance = require("../../models/clientRemittance.model");
const RazorpayxPayoutEvent = require("../../models/razorpayxPayoutEvent.model");
const { applyRazorpayXPayoutStatus } = require("../../services/razorpayX/applyRazorpayXPayoutStatus");
const { applyRazorpayXFundAccountValidation } = require("../../services/razorpayX/applyRazorpayXFundAccountValidation");

const verifyWebhookSignature = (rawBody, signature) => {
  const { webhookSecret } = getRazorpayXCredentials();
  const digest = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  return digest === signature;
};

const razorpayxWebhook = async (req, res) => {
  try {
    if (!isRazorpayXWebhookSecretConfigured()) {
      return res.status(503).json({
        success: false,
        message:
          "RazorpayX webhook is not configured (RAZORPAYX_WEBHOOK_SECRET missing). Use Fetch Payout / reconciliation until the secret is set.",
      });
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawBody = req.body;
    if (!Buffer.isBuffer(rawBody)) {
      return res.status(400).json({ success: false, message: "Invalid payload" });
    }
    if (!signature || !verifyWebhookSignature(rawBody, signature)) {
      return res.status(400).json({ success: false, message: "Invalid signature" });
    }

    const payload = JSON.parse(rawBody.toString("utf8"));
    const validationEntity = payload?.payload?.["fund_account.validation"]?.entity;
    const payout = payload?.payload?.payout?.entity;
    const eventId =
      payload?.id ||
      (validationEntity?.id
        ? `fav:${validationEntity.id}:${payload?.event || ""}`
        : `${payload?.event}:${payout?.id || ""}`);
    if (!eventId) {
      return res.status(400).json({ success: false, message: "Missing event id" });
    }

    try {
      await RazorpayxPayoutEvent.create({
        eventId: String(eventId),
        payoutId: payout?.id || validationEntity?.id || "",
        eventType: payload?.event || "",
        payload,
      });
    } catch (error) {
      if (error?.code === 11000) {
        return res.json({ success: true, duplicate: true });
      }
      throw error;
    }

    if (
      validationEntity?.id &&
      String(payload?.event || "").startsWith("fund_account.validation.")
    ) {
      const applied = await applyRazorpayXFundAccountValidation(validationEntity, {
        source: "webhook",
      });
      return res.json({ success: true, validation: applied });
    }

    if (!payout?.id) {
      return res.json({ success: true, ignored: true });
    }

    const remittance = await ClientRemittance.findOne({
      razorpayXPayoutId: payout.id,
    });
    if (!remittance) {
      return res.json({ success: true, orphaned: true });
    }

    const amountPaise = Number(payout.amount || 0);
    const expectedPaise = Math.round(Number(remittance.totalPayableAmount || 0) * 100);
    if (amountPaise && expectedPaise && amountPaise !== expectedPaise) {
      return res.status(409).json({ success: false, message: "Amount mismatch" });
    }

    await applyRazorpayXPayoutStatus({
      remittance,
      providerStatus: payout.status,
      utrNumber: payout.utr || "",
      failureReason: payout.failure_reason || "",
      paymentDate: payout.created_at ? new Date(payout.created_at * 1000) : new Date(),
      source: "webhook",
      rawPayload: payout,
    });

    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { razorpayxWebhook };