const path = require("path");
const { loadEnv } = require("./config/loadEnv");

loadEnv();

const { isRazorpayConfigured, razorpayConfigHint } = require("./utils/razorpayClient");
if (!isRazorpayConfigured()) {
  console.warn(`[razorpay] Wallet recharge unavailable. ${razorpayConfigHint()}`);
}

const express = require('express');
const cors = require("cors");
const cookieParser = require("cookie-parser");

const connectToDB = require("./config/db");
const authRouter = require('./routes/auth.routes');
const companyRouter = require('./routes/company.routes');
const uploadRouter = require('./routes/upload.routes');
const orderRouter = require('./routes/order.routes');
const dashboardRouter = require('./routes/dashboard.routes');
const courierRouter = require('./routes/courier.routes');
const assignAwbRouter = require('./routes/assignAwb.routes');
const generateLabelRouter = require('./routes/labelGeneration.routes');
const contactRouter = require('./routes/contact.routes');
const shipmentRouter = require('./routes/shipment.routes');
const trackingRouter = require('./routes/tracking.routes');
const pickupRouter = require('./routes/pickupRoute.controllers');
const productRouter = require('./routes/product.routes');
const reversePickupRouter = require('./routes/reversePickup.routes');
const pickupScheduleRouter = require('./routes/pickupSchedule.routes');
const ticketRouter = require('./routes/ticket.routes');
const rateRouter = require('./routes/rate.routes');
const billingRouter = require('./routes/billing.routes');
const walletRouter = require('./routes/wallet.routes');
const razorpayRouter = require('./routes/razorpay.routes');
const pincodeZoneRouter = require('./routes/pincodeZone.routes');
const delhiveryRouter = require('./routes/delhivery.routes');
const codRemittanceRouter = require('./routes/codRemittance.routes');

const app = express();

app.use(cookieParser());
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.set("Pragma", "no-cache");
  next();
});
app.use(cors({
  origin: [
    "http://localhost:5173",
    "https://aaysh.vercel.app",
    "https://www.aayshexpress.com",
  ],
  credentials: true
}));

const razorpayWalletWebhook = require("./controllers/walletControllers/razorpayWebhook.controllers");
app.post(
  "/api/wallet/razorpay/webhook",
  express.raw({ type: "application/json" }),
  razorpayWalletWebhook
);

const razorpayxWebhook = require("./controllers/codRemittance/razorpayxWebhook.controllers");
app.post(
  "/api/webhooks/razorpayx",
  express.raw({ type: "application/json" }),
  razorpayxWebhook.razorpayxWebhook
);

const jsonDefault = express.json();
const jsonBillingInvoice = express.json({ limit: "5mb" });

const usesBillingInvoiceLargeJsonBody = (req) => {
  if (["GET", "HEAD", "DELETE"].includes(req.method)) {
    return false;
  }
  const path = String(req.originalUrl || req.url || "").split("?")[0];
  if (!path.startsWith("/api/billing/invoice")) {
    return false;
  }
  return path !== "/api/billing/invoice/preview-excel";
};

app.use((req, res, next) => {
  const parser = usesBillingInvoiceLargeJsonBody(req)
    ? jsonBillingInvoice
    : jsonDefault;
  return parser(req, res, next);
});
app.use(express.urlencoded({ extended: true }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// require("./cron/pickupCron");

// Public AWB tracking (no login) — registered before authenticated routers
const getOrderByAwbController = require("./controllers/ordersControllers/getOrdersByAwb.controllers");
app.get("/api/public/orders/awb/:awbNumber", getOrderByAwbController);
app.get("/api/orders/awb/:awbNumber", getOrderByAwbController);

const aisensyRouter = require("./routes/aisensy.routes");
app.use("/api", aisensyRouter);

app.use('/api', authRouter);
app.use('/api', companyRouter);
app.use('/api', shipmentRouter);
app.use('/api', trackingRouter);
app.use('/api', pickupRouter);
app.use('/api', uploadRouter);
app.use('/api', orderRouter);
app.use('/api', productRouter);
app.use('/api', reversePickupRouter);
app.use('/api', pickupScheduleRouter);
app.use('/api', ticketRouter);
app.use('/api', dashboardRouter);
app.use('/api', courierRouter);
app.use('/api', assignAwbRouter);
app.use('/api', generateLabelRouter);
app.use('/api', contactRouter)
app.use('/api', rateRouter)
app.use('/api', billingRouter)
app.use('/api', walletRouter)
app.use('/api', razorpayRouter)
app.use('/api', pincodeZoneRouter)
app.use('/api', delhiveryRouter)
app.use('/api', codRemittanceRouter)


connectToDB()
  .then(() => {
    const { startDelhiveryTrackingCron } = require("./cron/delhiveryTrackingCron");
    startDelhiveryTrackingCron();
    const { startTrackonTrackingCron } = require("./cron/trackonTrackingCron");
    startTrackonTrackingCron();
    const { startRazorpayxPayoutReconcileJob } = require("./services/codRemittance/reconcileRazorpayxPayouts");
    startRazorpayxPayoutReconcileJob();
    app.listen(3000, () => {
      console.log("Server is running on port 3000");
    });
  })
  .catch((err) => {
    console.error("DB connection error:", err.message);
    process.exit(1);
  });