const assert = require("assert");
const { formatInsufficientWalletMessage, round2 } = require("./walletService");

const message = formatInsufficientWalletMessage({ balance: 200, required: 250 });
assert.match(message, /Available: ₹200\.00/);
assert.match(message, /Required: ₹250\.00/);
assert.match(message, /Shortfall: ₹50\.00/);

assert.strictEqual(round2(300 - 250), 50);

console.log("walletCreateAffordability.test.js: all assertions passed");