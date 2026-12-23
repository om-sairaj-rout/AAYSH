const truthy = (v) => ["1", "true", "yes", "on"].includes(String(v || "").toLowerCase());

const isRazorpayXEnabled = () => truthy(process.env.RAZORPAYX_ENABLED);

const isRazorpayXLive = () =>
  String(process.env.RAZORPAYX_MODE || "test").toLowerCase() === "live";

const getRazorpayXCredentials = () => ({
  keyId: String(process.env.RAZORPAYX_KEY_ID || "").trim(),
  keySecret: String(process.env.RAZORPAYX_KEY_SECRET || "").trim(),
  accountNumber: String(process.env.RAZORPAYX_ACCOUNT_NUMBER || "").trim(),
  webhookSecret: String(process.env.RAZORPAYX_WEBHOOK_SECRET || "").trim(),
});

const isRazorpayXConfigured = () => {
  const { keyId, keySecret, accountNumber } = getRazorpayXCredentials();
  return Boolean(keyId && keySecret && accountNumber);
};

/** Webhook signing secret — optional in test mode; required for live payouts. */
const isRazorpayXWebhookSecretConfigured = () =>
  Boolean(getRazorpayXCredentials().webhookSecret);

const assertRazorpayXPayoutAllowed = () => {
  if (!isRazorpayXEnabled()) {
    const err = new Error("RazorpayX payouts are disabled (RAZORPAYX_ENABLED=false).");
    err.code = "RAZORPAYX_DISABLED";
    throw err;
  }
  if (!isRazorpayXConfigured()) {
    const err = new Error("RazorpayX credentials are not configured.");
    err.code = "RAZORPAYX_NOT_CONFIGURED";
    throw err;
  }
  if (isRazorpayXLive() && process.env.NODE_ENV !== "production") {
    const err = new Error("Live RazorpayX payouts are blocked outside production.");
    err.code = "RAZORPAYX_LIVE_BLOCKED";
    throw err;
  }
  if (isRazorpayXLive() && !isRazorpayXWebhookSecretConfigured()) {
    const err = new Error(
      "Live RazorpayX payouts require RAZORPAYX_WEBHOOK_SECRET. Configure the webhook in RazorpayX and set the secret."
    );
    err.code = "RAZORPAYX_WEBHOOK_REQUIRED";
    throw err;
  }
};

/** Explicit opt-in: simulated bank verification for RazorpayX test mode only (no penny-drop). */
const isRazorpayXTestBankSimulationEnabled = () =>
  isRazorpayXEnabled() &&
  isRazorpayXConfigured() &&
  !isRazorpayXLive() &&
  truthy(process.env.RAZORPAYX_TEST_BANK_SIMULATION);

module.exports = {
  isRazorpayXEnabled,
  isRazorpayXLive,
  isRazorpayXConfigured,
  isRazorpayXWebhookSecretConfigured,
  isRazorpayXTestBankSimulationEnabled,
  getRazorpayXCredentials,
  assertRazorpayXPayoutAllowed,
};