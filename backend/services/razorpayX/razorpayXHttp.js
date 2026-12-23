const axios = require("axios");
const { getRazorpayXCredentials } = require("../../config/razorpayXConfig");

const razorpayXRequest = async ({ method, path, data, headers = {} }) => {
  const { keyId, keySecret } = getRazorpayXCredentials();
  const url = `https://api.razorpay.com/v1${path}`;
  try {
    const response = await axios({
      method,
      url,
      data,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      auth: { username: keyId, password: keySecret },
      timeout: Number(process.env.RAZORPAYX_REQUEST_TIMEOUT_MS) || 30000,
      validateStatus: () => true,
    });
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      data: response.data,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err.message || "RazorpayX request failed",
      uncertain: true,
    };
  }
};

module.exports = { razorpayXRequest };