const assert = require("assert");
const {
  resolveConfiguredOperatorCompanyID,
} = require("./operatorCompany");
const {
  filterCouriersForPrepaidAssignment,
} = require("./prepaidCourierPolicy");

const originalOperator = process.env.AAYSH_OPERATOR_COMPANY_ID;

try {
  delete process.env.AAYSH_OPERATOR_COMPANY_ID;
  assert.throws(
    () => resolveConfiguredOperatorCompanyID(),
  (err) => err.code === "OPERATOR_COMPANY_NOT_CONFIGURED"
  );
} finally {
  if (originalOperator !== undefined) {
    process.env.AAYSH_OPERATOR_COMPANY_ID = originalOperator;
  }
}

process.env.AAYSH_OPERATOR_COMPANY_ID = "  aaysh-000007 ";
assert.strictEqual(resolveConfiguredOperatorCompanyID(), "AAYSH-000007");

const mixedCouriers = [
  { courierId: "1", courierName: "JETLINE" },
  { courierId: "2", courierName: "TRACKON" },
  { courierId: "3", courierName: "DELIVERY" },
];

const prepaid = filterCouriersForPrepaidAssignment(
  { paymentMethod: "Prepaid", isReversePickup: false },
  mixedCouriers,
  {}
);
assert.strictEqual(prepaid.error, null);
assert.strictEqual(prepaid.couriers.length, 1);
assert.strictEqual(prepaid.couriers[0].courierName, "TRACKON");

const pin382150 = filterCouriersForPrepaidAssignment(
  { paymentMethod: "Prepaid", isReversePickup: false },
  [
    { courierId: "1", courierName: "JETLINE" },
    { courierId: "3", courierName: "DELIVERY" },
  ],
  { service: "surface" }
);
assert.ok(pin382150.error.includes("TRACKON is not serviceable"));

const codInTrackon = filterCouriersForPrepaidAssignment(
  { paymentMethod: "COD", isReversePickup: false },
  mixedCouriers,
  {}
);
assert.ok(codInTrackon.error.includes("Delhivery"));

const manualOverride = filterCouriersForPrepaidAssignment(
  { paymentMethod: "Prepaid" },
  mixedCouriers,
  { forcedCourierId: "1" }
);
assert.strictEqual(manualOverride.couriers.length, 3);
assert.strictEqual(manualOverride.error, null);

const reversePickupCod = filterCouriersForPrepaidAssignment(
  { paymentMethod: "COD", isReversePickup: true },
  mixedCouriers,
  {}
);
assert.strictEqual(reversePickupCod.error, null);
assert.strictEqual(reversePickupCod.couriers.length, 3);

const Order = require("../models/upload/order.model");
const Courier = require("../models/awb/courier.model");
const { splitOrdersByCourier } = require("./assignOrdersWithCourierRouting");

const splitPayload = [
  {
    orderId: "507f1f77bcf86cd799439011",
    paymentMethod: "COD",
    isReversePickup: true,
  },
  {
    orderId: "507f1f77bcf86cd799439012",
    paymentMethod: "COD",
    isReversePickup: false,
  },
  {
    orderId: "507f1f77bcf86cd799439013",
    paymentMethod: "Prepaid",
    isReversePickup: false,
  },
];

const originalOrderFind = Order.find;
const originalCourierFind = Courier.find;
Order.find = () => ({
  select: () => ({
    lean: async () =>
      splitPayload.map((row) => ({
        _id: row.orderId,
        paymentMethod: row.paymentMethod,
        isReversePickup: row.isReversePickup,
        preferredCourierId: null,
      })),
  }),
});
Courier.find = () => ({
  select: () => ({ lean: async () => [] }),
});

(async () => {
  const split = await splitOrdersByCourier(
    splitPayload.map((row) => ({ orderId: row.orderId })),
    {}
  );
  assert.strictEqual(split.delhiveryCod.length, 1);
  assert.strictEqual(split.trackon.length, 2);
  Order.find = originalOrderFind;
  Courier.find = originalCourierFind;
  console.log("operatorDelhiveryPickup.test.js: all assertions passed");
})().catch((err) => {
  Order.find = originalOrderFind;
  Courier.find = originalCourierFind;
  throw err;
});