/**
 * Read-only tracking audit — compares MongoDB shipping status vs courier APIs.
 * Does not call sync workers or write to DB.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Company = require("../models/company.model");
const Order = require("../models/upload/order.model");
const Shipping = require("../models/upload/shipping.model");
const { fetchTrackonAwbTracking } = require("../services/trackon/trackonAwbTrackingApi");
const { parseTrackonTrackingPayload } = require("../services/trackon/trackonTrackParse");
const {
  pickBestForwardTrackonStatusEvent,
  shouldApplyTrackonMappedStatus,
  rankOf,
} = require("../services/trackon/trackonStatusMapping");
const {
  shouldPollTrackonShipping,
  isTrackonForwardCourier,
} = require("../services/trackon/trackonTrackingEligibility");
const {
  shouldPollDelhiveryShipping,
  isDelhiveryManifestReady,
} = require("../services/delhivery/delhiveryTrackingEligibility");
const { fetchDelhiveryPackagesTrackBulk } = require("../services/delhivery/delhiveryPackageTrackApi");
const {
  buildLatestTrackingSnapshot,
  parseBulkTrackResponse,
} = require("../services/delhivery/delhiveryTrackParse");
const { resolveAayshStatusFromSnapshot } = require("../services/delhivery/delhiveryStatusMapping");
const { isTrackonTrackingEnabled, isTrackonTrackingConfigured } = require("../config/trackonTrackingConfig");

const TERMINAL = new Set(["Delivered", "Cancelled", "RTO", "Returned", "Exchange"]);
const ACTIVE_STATUSES = new Set([
  "Booked",
  "Shipped",
  "In Transit",
  "Out For Delivery",
  "Undelivered",
  "Delayed",
  "Delivered",
  "RTO",
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const API_DELAY_MS = 350;

const statusMismatchReason = ({
  dbStatus,
  courierStatus,
  wouldApply,
  shouldPoll,
  pollEligibleReason,
  apiError,
  syncAt,
}) => {
  if (apiError) return `Courier API: ${apiError}`;
  if (!courierStatus) return "Could not derive Aaysh status from courier response";
  if (dbStatus === courierStatus) return null;

  const dbR = rankOf(dbStatus);
  const cR = rankOf(courierStatus);

  if (dbStatus === "Delivered" && courierStatus !== "Delivered" && courierStatus !== "RTO") {
    return "DB marked Delivered but courier shows earlier lifecycle (suspected premature close)";
  }
  if (dbStatus === "RTO" && courierStatus === "Delivered") {
    return "DB is RTO but courier shows Delivered (conflict)";
  }
  if (cR > dbR) {
    if (!shouldPoll) {
      return `Courier ahead (${courierStatus} vs ${dbStatus}) but auto-poll excluded: ${pollEligibleReason}`;
    }
    if (wouldApply === false) {
      return `Courier ahead (${courierStatus}) but shouldApplyTrackonMappedStatus blocks update from ${dbStatus}`;
    }
    if (syncAt) {
      const ageH = (Date.now() - new Date(syncAt).getTime()) / 3600000;
      if (ageH > 1) {
        return `Courier ahead (${courierStatus} vs ${dbStatus}); worker eligible but last sync ${ageH.toFixed(1)}h ago — worker lag, API failure, or backlog`;
      }
    }
    return `Courier ahead: ${courierStatus} vs DB ${dbStatus} (recent sync may be pending)`;
  }
  if (cR < dbR && cR >= 0) {
    return `DB ahead of courier best-forward status (${dbStatus} vs ${courierStatus}) — manual update or mapping divergence`;
  }
  return `Status differs: DB ${dbStatus}, courier ${courierStatus}`;
};

const pollIneligibleReason = (shipping, order, courierKind) => {
  if (courierKind === "trackon") {
    if (!isTrackonForwardCourier(shipping)) return "not Trackon courier";
    if (!String(shipping.awbNumber || "").trim()) return "missing AWB";
    if (order?.isReversePickup) return "reverse pickup";
    const st = String(shipping.shippingStatus || "").trim();
    if (st === "Pending" || st === "Booked") return "status before Shipped";
    if (TERMINAL.has(st)) return "terminal status in DB (worker stops polling)";
    if (!shouldPollTrackonShipping(shipping, order)) return "shouldPollTrackonShipping false";
    return "eligible";
  }
  if (!String(shipping.courierName || "").trim().match(/^delhivery$/i)) return "not Delhivery";
  if (!isDelhiveryManifestReady(shipping)) return "Delhivery manifest not ready (manifest status/master AWB)";
  if (order?.isReversePickup) return "reverse pickup";
  const st = String(shipping.shippingStatus || "").trim();
  if (st === "Pending" || st === "Booked") return "status before Shipped";
  if (TERMINAL.has(st)) return "terminal status in DB";
  if (!shouldPollDelhiveryShipping(shipping, order)) return "shouldPollDelhiveryShipping false";
  return "eligible";
};

const courierKind = (shipping) => {
  const name = String(shipping.courierName || "").trim();
  if (/^delhivery$/i.test(name)) return "delhivery";
  if (/^trackon/i.test(name)) return "trackon";
  return "other";
};

const run = async () => {
  const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!mongoUri) throw new Error("MONGODB_URI required");
  await mongoose.connect(mongoUri);

  const envFlags = {
    trackonWorkerEnabled: isTrackonTrackingEnabled(),
    trackonConfigured: isTrackonTrackingConfigured(),
    delhiveryWorkerEnabled:
      String(process.env.DELHIVERY_TRACKING_WORKER_ENABLED || "true").toLowerCase() !==
      "false",
    trackonPollIntervalMsDefault: 20 * 60 * 1000,
    delhiveryPollIntervalMsDefault: 20 * 60 * 1000,
    cronSchedule: "*/10 * * * * IST",
    batchSizeDefault: 40,
  };

  const companies = await Company.find({})
    .select("companyID companyName")
    .sort({ companyID: 1 })
    .lean();
  const companyMap = new Map(
    companies.map((c) => [c.companyID, c.companyName || c.companyID])
  );

  const shippings = await Shipping.find({
    awbNumber: { $exists: true, $ne: "" },
  })
    .select(
      "orderId awbNumber courierName shippingStatus trackonLastSyncedEventAt trackonTrackingNextPollAt trackonTrackingLastError trackonTrackingClaimExpiresAt delhiveryLastSyncedScanAt delhiveryTrackingNextPollAt delhiveryTrackingLastError delhiveryManifestStatus delhiveryManifestedAt delhiveryMasterAwb updatedAt"
    )
    .lean();

  const orderIds = [...new Set(shippings.map((s) => String(s.orderId)))];
  const orders = await Order.find({ _id: { $in: orderIds } })
    .select("_id companyID externalOrderId isReversePickup")
    .lean();
  const orderMap = new Map(orders.map((o) => [String(o._id), o]));

  const byCompany = new Map();
  for (const c of companies) {
    byCompany.set(c.companyID, {
      companyID: c.companyID,
      companyName: companyMap.get(c.companyID),
      totalWithAwb: 0,
      activeShipments: 0,
      checkedAgainstCourier: 0,
      synced: 0,
      mismatches: [],
      notSyncedRecently: [],
      apiSkipped: [],
      lastSuccessfulSyncSamples: [],
    });
  }

  const trackonRows = [];
  const delhiveryRows = [];

  for (const s of shippings) {
    const order = orderMap.get(String(s.orderId));
    const companyID = order?.companyID;
    if (!companyID || !byCompany.has(companyID)) continue;

    const bucket = byCompany.get(companyID);
    bucket.totalWithAwb += 1;
    const st = String(s.shippingStatus || "Pending").trim();
    if (ACTIVE_STATUSES.has(st)) bucket.activeShipments += 1;

    const kind = courierKind(s);
    if (kind === "trackon") trackonRows.push({ s, order, bucket });
    else if (kind === "delhivery") delhiveryRows.push({ s, order, bucket });
  }

  // —— Delhivery bulk (read-only GET) ——
  const delWaybills = delhiveryRows.map((r) => String(r.s.awbNumber).trim());
  const delRawMap = new Map();
  if (delWaybills.length) {
    const bulk = await fetchDelhiveryPackagesTrackBulk(delWaybills);
    if (bulk.ok && bulk.raw) {
      const waybillToRaw = parseBulkTrackResponse(bulk.raw);
      for (const [wb, raw] of waybillToRaw.entries()) {
        delRawMap.set(wb, raw);
      }
    } else if (!bulk.ok) {
      for (const row of delhiveryRows) {
        row.bucket.apiSkipped.push({
          awb: row.s.awbNumber,
          reason: bulk.message || bulk.error_code || "Delhivery bulk track failed",
        });
      }
    }
  }

  const processRow = async (row, kind, courierStatus, apiError, rawHint) => {
    const { s, order, bucket } = row;
    const dbStatus = String(s.shippingStatus || "Pending").trim();
    const shouldPoll =
      kind === "trackon"
        ? shouldPollTrackonShipping(s, order)
        : shouldPollDelhiveryShipping(s, order);
    const pollReason = pollIneligibleReason(s, order, kind);

    let wouldApply = true;
    if (kind === "trackon" && courierStatus) {
      wouldApply = shouldApplyTrackonMappedStatus(dbStatus, courierStatus);
    }

    const syncAt =
      kind === "trackon"
        ? s.trackonLastSyncedEventAt
        : s.delhiveryLastSyncedScanAt;

    if (apiError || courierStatus) {
      bucket.checkedAgainstCourier += 1;
    }

    const reason = statusMismatchReason({
      dbStatus,
      courierStatus,
      wouldApply,
      shouldPoll,
      pollEligibleReason: pollReason,
      apiError,
      syncAt,
    });

    if (!apiError && courierStatus && dbStatus === courierStatus) {
      bucket.synced += 1;
    } else if (reason && courierStatus && dbStatus !== courierStatus) {
      bucket.mismatches.push({
        orderId: order.externalOrderId,
        awbNumber: s.awbNumber,
        courier: s.courierName,
        dbStatus,
        courierStatus,
        lastSyncAt: syncAt || null,
        wouldPoll: shouldPoll,
        pollIneligibleReason: pollReason !== "eligible" ? pollReason : null,
        reason,
        rawHint: rawHint || null,
      });
    } else if (apiError) {
      bucket.apiSkipped.push({
        orderId: order.externalOrderId,
        awb: s.awbNumber,
        reason: apiError,
      });
    }

    const staleThresholdMs = 24 * 3600 * 1000;
    if (
      shouldPoll &&
      (!syncAt || Date.now() - new Date(syncAt).getTime() > staleThresholdMs)
    ) {
      bucket.notSyncedRecently.push({
        orderId: order.externalOrderId,
        awbNumber: s.awbNumber,
        dbStatus,
        lastSyncAt: syncAt || null,
        nextPollAt:
          kind === "trackon"
            ? s.trackonTrackingNextPollAt
            : s.delhiveryTrackingNextPollAt,
        trackingLastError:
          kind === "trackon"
            ? s.trackonTrackingLastError
            : s.delhiveryTrackingLastError,
      });
    }

    if (syncAt) {
      bucket.lastSuccessfulSyncSamples.push(new Date(syncAt).getTime());
    }
  };

  for (const row of delhiveryRows) {
    const wb = String(row.s.awbNumber).trim();
    const raw = delRawMap.get(wb);
    let courierStatus = null;
    let apiError = null;
    let rawHint = null;
    if (!isDelhiveryManifestReady(row.s)) {
      apiError = null;
      // still try API if we have raw
    }
    if (raw) {
      const snapshot = buildLatestTrackingSnapshot(raw);
      const mapped = resolveAayshStatusFromSnapshot(snapshot);
      courierStatus = mapped.aayshStatus || null;
      rawHint = snapshot.status || snapshot.statusType || "";
    } else if (!delRawMap.size && delWaybills.length) {
      apiError = "No Delhivery track response for waybill";
    } else if (!raw) {
      apiError = "Waybill missing from bulk track response";
    }
    await processRow(row, "delhivery", courierStatus, apiError, rawHint);
  }

  for (const row of trackonRows) {
    const awb = String(row.s.awbNumber).trim();
    await sleep(API_DELAY_MS);
    const api = await fetchTrackonAwbTracking(awb);
    let courierStatus = null;
    let apiError = null;
    let rawHint = null;

    if (!api.ok) {
      apiError = api.message || api.error_code || "Trackon API error";
    } else {
      const parsed = parseTrackonTrackingPayload(api.raw);
      const best = pickBestForwardTrackonStatusEvent(parsed.events);
      courierStatus = best?.mapped?.aayshStatus || null;
      rawHint = best?.ev?.trackingCode || parsed?.summaryCode || "";
      if (!courierStatus && parsed.events?.length) {
        const codes = [...new Set(parsed.events.map((e) => e.trackingCode))].slice(0, 8);
        rawHint = `unmapped/unknown codes: ${codes.join(",")}`;
      }
    }
    await processRow(row, "trackon", courierStatus, apiError, rawHint);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    envFlags,
    limitations: [
      "Production application logs not available in this workspace.",
      "Cannot confirm cron/process manager on live server from local audit.",
      "Trackon calls are sequential with rate limiting; Delhivery uses bulk GET (read-only).",
    ],
    companies: [],
    global: {
      shipmentsWithAwb: shippings.length,
      trackonChecked: trackonRows.length,
      delhiveryChecked: delhiveryRows.length,
      totalMismatches: 0,
    },
  };

  for (const bucket of byCompany.values()) {
    if (bucket.lastSuccessfulSyncSamples.length) {
      bucket.lastSuccessfulSyncAt = new Date(
        Math.max(...bucket.lastSuccessfulSyncSamples)
      ).toISOString();
    } else {
      bucket.lastSuccessfulSyncAt = null;
    }
    delete bucket.lastSuccessfulSyncSamples;
    bucket.notSyncedRecently = bucket.notSyncedRecently.slice(0, 25);
    bucket.mismatches = bucket.mismatches.slice(0, 50);
    report.global.totalMismatches += bucket.mismatches.length;
    if (bucket.totalWithAwb > 0) report.companies.push(bucket);
  }

  report.companies.sort((a, b) => b.mismatches.length - a.mismatches.length);

  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
};

run().catch((e) => {
  console.error(e);
  process.exit(1);
});