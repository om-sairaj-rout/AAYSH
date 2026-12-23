const { assertAdminCodAccess } = require("./helpers");
const { getRazorpayXBalance } = require("../../services/razorpayX/razorpayXBalance");
const {
  isRazorpayXConfigured,
  isRazorpayXEnabled,
} = require("../../config/razorpayXConfig");

const getAdminRazorpayXBalance = async (req, res) => {
  try {
    if (!assertAdminCodAccess(req.user, "read")) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const refresh =
      req.query.refresh === "1" ||
      req.query.refresh === "true" ||
      String(req.query.refresh || "").toLowerCase() === "yes";

    if (!isRazorpayXEnabled() || !isRazorpayXConfigured()) {
      return res.status(503).json({
        success: false,
        available: false,
        message: "RazorpayX is not configured or disabled.",
      });
    }

    const balance = await getRazorpayXBalance({ refresh });
    return res.json({
      success: true,
      available: true,
      balance,
    });
  } catch (error) {
    const status =
      error.code === "RAZORPAYX_RATE_LIMIT"
        ? 429
        : error.code === "RAZORPAYX_DISABLED" || error.code === "RAZORPAYX_NOT_CONFIGURED"
          ? 503
          : 502;
    return res.status(status).json({
      success: false,
      available: false,
      message: error.message,
      code: error.code || "RAZORPAYX_BALANCE_FAILED",
    });
  }
};

module.exports = { getAdminRazorpayXBalance };