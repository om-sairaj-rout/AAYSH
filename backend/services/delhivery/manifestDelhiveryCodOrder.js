const Order = require("../../models/upload/order.model");
const Shipping = require("../../models/upload/shipping.model");
const User = require("../../models/user.model");
const Company = require("../../models/company.model");
const DelhiveryPickupLocation = require("../../models/delhiveryPickupLocation.model");
const DelhiveryShipmentManifest = require("../../models/delhiveryShipmentManifest.model");
const { runDelhiveryCodPrecheck } = require("./delhiveryCodPrecheck");
const { createDelhiveryShipment } = require("./delhiveryCreateShipmentApi");
const {
  buildSpsPayload,
  buildMpsPayload,
} = require("./buildDelhiveryShipmentPayload");
const {
  claimDelhiveryAwbsForOrder,
  releaseClaimedDelhiveryAwbs,
  markDelhiveryAwbsBooked,
} = require("./delhiveryAwbAssignment");
const {
  releaseOrQuarantineFailedManifestAwbs,
} = require("./delhiveryAwbPoolRelease");
const { resolveDelhiveryShippingMode } = require("../../constants/delhiveryShippingMode");
const {
  assertUserCanAccessOrder,
  splitCodAmountsForMps,
  sanitizeDelhiveryResponseForStorage,
} = require("../../utils/delhiveryShipmentHelpers");
const { parseISODateOnly, now } = require("../../utils/dateTime");
const {
  acquireManifestLock,
  updateManifestWithLock,
  finalizeManifestWithLock,
  markCmuRequestSent,
} = require("./delhiveryManifestLock");
const { formatDelhiveryUserError } = require("./delhiveryUserFacingErrors");
const { verifyDelhiveryWaybillsExist } = require("./delhiveryCmuOutcomeVerify");
const { resolveConfiguredOperatorCompanyID } = require("../../utils/operatorCompany");
const { buildTerminalFailureManifestPatch } = require("./delhiveryManifestRetryState");
const { LOCK_TTL_MS } = require("./delhiveryManifestLock");

const manifestFailure = (error, extra = {}) => ({
  success: false,
  error,
  ...extra,
});

const confirmPackagesInResponse = (packageResults, claimedAwbs) => {
  const expected = claimedAwbs.map((r) => String(r.awbNumber));
  if (!Array.isArray(packageResults) || !packageResults.length) {
    return { ok: false, reason: "NO_PACKAGE_RESULTS" };
  }

  const byWaybill = new Map(
    packageResults
      .filter((p) => p.waybill)
      .map((p) => [String(p.waybill), p])
  );

  for (const waybill of expected) {
    const row = byWaybill.get(waybill);
    if (!row || row.success !== true) {
      return { ok: false, reason: "PACKAGE_NOT_CONFIRMED", waybill };
    }
  }

  return { ok: true };
};

const loadPickupLocation = async ({ pickupLocationId, operatorCompanyID }) => {
  const location = await DelhiveryPickupLocation.findOne({
    _id: pickupLocationId,
    companyID: operatorCompanyID,
    active: true,
  }).lean();

  if (!location) {
    const err = new Error(
      "Active Delhivery pickup location not found for your company."
    );
    err.code = "PICKUP_LOCATION_INVALID";
    throw err;
  }

  if (!location.facilityName?.trim()) {
    const err = new Error("Pickup location facility name is missing.");
    err.code = "PICKUP_LOCATION_INVALID";
    throw err;
  }

  return location;
};

const completeDelhiveryBooking = async ({
  order,
  pickupLocation,
  service,
  pickupDate,
  pickupTime,
  notes,
  type,
  claimedAwbs,
  apiPayload,
  apiResult,
  manifest,
  lockOwnerToken,
}) => {
  const expectedWaybills = claimedAwbs.map((r) => r.awbNumber);
  await markDelhiveryAwbsBooked(expectedWaybills, order._id);

  const parsedPickupDate = parseISODateOnly(pickupDate);
  const masterAwb = claimedAwbs[0].awbNumber;
  const childAwbs = claimedAwbs.slice(1).map((r) => r.awbNumber);

  await Shipping.updateOne(
    { orderId: order._id },
    {
      $set: {
        awbNumber: masterAwb,
        courierName: "Delhivery",
        courierId: null,
        serviceType: service,
        pickupDate: parsedPickupDate,
        requestedPickupDate: parsedPickupDate,
        pickupTime,
        pickupInstructions: notes,
        pickupLocation: pickupLocation.facilityName,
        pickupStatus: "Scheduled",
        shippingStatus: "Booked",
        bookedAt: now(),
        totalWeight: order.chargeableWeight || order.weight || 0,
        delhiveryManifestStatus: "success",
        delhiveryShipmentType: type,
        delhiveryMasterAwb: masterAwb,
        delhiveryChildAwbs: childAwbs,
        delhiveryPickupLocationId: pickupLocation._id,
        delhiveryPickupFacilityName: pickupLocation.facilityName,
        delhiveryManifestedAt: now(),
      },
    },
    { upsert: false }
  );

  await finalizeManifestWithLock(manifest._id, lockOwnerToken, {
    manifestStatus: "success",
    manifestedAt: now(),
    masterAwb,
    childAwbs,
    httpStatus: apiResult?.http_status,
    lastError: "",
    delhiveryResponse: sanitizeDelhiveryResponseForStorage(apiResult?.raw),
    packages: claimedAwbs.map((r, idx) => ({
      waybill: r.awbNumber,
      weightGrams: Number(apiPayload.shipments?.[idx]?.weight) || 0,
      delhiveryStatus: "Success",
    })),
  });

  return {
    success: true,
    awbNumber: masterAwb,
    childAwbs,
    shipmentType: type,
    courier: "Delhivery",
    serviceType: service,
    pickupFacilityName: pickupLocation.facilityName,
  };
};

const manifestDelhiveryCodOrder = async ({
  orderId,
  user,
  serviceType,
  pickupDate,
  pickupTime = "11:00",
  pickupLocationId,
  notes = "",
  shipmentType = "SPS",
  packages = null,
}) => {
  const service = String(serviceType || "").toLowerCase();
  const modeCheck = resolveDelhiveryShippingMode(service);
  if (!modeCheck.ok) {
    return manifestFailure(modeCheck.message);
  }

  const order = await Order.findById(orderId).lean();
  const access = assertUserCanAccessOrder(order, user);
  if (!access.ok) {
    return manifestFailure(access.message);
  }

  const shipping = await Shipping.findOne({ orderId: order._id }).lean();
  if (shipping?.awbNumber && shipping?.delhiveryManifestStatus === "success") {
    return {
      success: true,
      duplicate: true,
      awbNumber: shipping.awbNumber,
      childAwbs: shipping.delhiveryChildAwbs || [],
      shipmentType: shipping.delhiveryShipmentType,
    };
  }

  if (shipping?.awbNumber && shipping?.courierName === "Delhivery") {
    return manifestFailure("AWB already assigned on this shipment.", {
      awbNumber: shipping.awbNumber,
    });
  }

  const companyID = String(order.companyID || "").trim().toUpperCase();

  let operatorCompanyID;
  try {
    operatorCompanyID = resolveConfiguredOperatorCompanyID();
  } catch (configErr) {
    return manifestFailure(configErr.message, {
      error_code: configErr.code || "OPERATOR_COMPANY_NOT_CONFIGURED",
    });
  }

  let pickupLocation;
  try {
    pickupLocation = await loadPickupLocation({
      pickupLocationId,
      operatorCompanyID,
    });
  } catch (pickupErr) {
    return manifestFailure(
      pickupErr.message || "Delhivery pickup location validation failed.",
      { error_code: pickupErr.code }
    );
  }

  const {
    validateDelhiveryConsigneePhone,
  } = require("./delhiveryConsigneePhone");
  const phoneCheck = validateDelhiveryConsigneePhone(order);
  if (!phoneCheck.ok) {
    return manifestFailure(phoneCheck.message, { error_code: "VALIDATION_ERROR" });
  }

  const {
    cleanupLegacyDelhiveryStateForOrder,
  } = require("./delhiveryLegacyOrderCleanup");
  await cleanupLegacyDelhiveryStateForOrder(order._id);

  const precheck = await runDelhiveryCodPrecheck({
    destinationPincode: order.destinationPincode,
    companyID,
    paymentMethod: "COD",
    serviceType: service,
    expectedPickupDate: pickupDate,
  });

  if (!precheck.skipped && precheck.can_proceed === false) {
    return manifestFailure(
      precheck.message ||
        "Delhivery COD is not serviceable for this destination."
    );
  }

  const lockResult = await acquireManifestLock(
    order._id,
    companyID,
    order.externalOrderId
  );

  if (!lockResult.locked) {
    if (lockResult.duplicate && lockResult.awbNumber) {
      return {
        success: true,
        duplicate: true,
        awbNumber: lockResult.awbNumber,
        childAwbs: lockResult.manifest?.childAwbs || [],
        shipmentType: lockResult.manifest?.shipmentType,
      };
    }
    if (lockResult.inProgress) {
      return manifestFailure(
        lockResult.message ||
          "Delhivery is still processing this shipment. Please try again in a moment.",
        { inProgress: true }
      );
    }
    return manifestFailure(
      lockResult.message || "Could not start Delhivery shipment for this order.",
      { inProgress: true }
    );
  }

  const { manifest, lockOwnerToken } = lockResult;
  const type = String(shipmentType || "SPS").toUpperCase();
  let packageInputs = null;
  let claimedAwbs = [];
  let apiPayload = null;
  let apiResult = null;

  try {
    const [seller, company] = await Promise.all([
      User.findById(order.uploadedBy).lean(),
      Company.findOne({ companyID }).lean(),
    ]);

    if (type === "MPS") {
      if (!Array.isArray(packages) || packages.length < 2) {
        throw Object.assign(
          new Error("MPS requires at least 2 packages with weight and dimensions."),
          { code: "VALIDATION_ERROR" }
        );
      }
      packageInputs = splitCodAmountsForMps(packages, order.invoiceValue);
      const awbClaim = await claimDelhiveryAwbsForOrder(
        order._id,
        packageInputs.length
      );
      if (!awbClaim.success) {
        throw Object.assign(new Error(awbClaim.message), {
          code: "AWB_POOL_EMPTY",
        });
      }
      claimedAwbs = awbClaim.awbs;
      apiPayload = buildMpsPayload({
        order,
        seller,
        company,
        serviceType: service,
        pickupFacilityName: pickupLocation.facilityName,
        reservedAwbs: claimedAwbs,
        packageInputs,
      });
    } else {
      const spsPackage =
        Array.isArray(packages) && packages[0] ? packages[0] : null;
      const awbClaim = await claimDelhiveryAwbsForOrder(order._id, 1);
      if (!awbClaim.success) {
        throw Object.assign(new Error(awbClaim.message), {
          code: "AWB_POOL_EMPTY",
        });
      }
      claimedAwbs = awbClaim.awbs;
      apiPayload = buildSpsPayload({
        order,
        seller,
        company,
        serviceType: service,
        pickupFacilityName: pickupLocation.facilityName,
        waybill: claimedAwbs[0].awbNumber,
        packageInput: spsPackage,
      });
    }

    await updateManifestWithLock(manifest._id, lockOwnerToken, {
      shipmentType: type,
      pickupLocationId: pickupLocation._id,
      pickupFacilityName: pickupLocation.facilityName,
      serviceType: service,
      requestSnapshot: {
        shipmentType: type,
        packageCount: type === "MPS" ? packageInputs.length : 1,
        attemptWaybills: claimedAwbs.map((r) => r.awbNumber),
      },
    });

    const cmuMarked = await markCmuRequestSent(manifest._id, lockOwnerToken);
    if (!cmuMarked) {
      throw Object.assign(
        new Error("Lost manifestation lock before Delhivery request."),
        { code: "LOCK_LOST" }
      );
    }

    apiResult = await createDelhiveryShipment(apiPayload);
    const waybills = claimedAwbs.map((r) => r.awbNumber);

    if (apiResult.uncertain) {
      const verify = await verifyDelhiveryWaybillsExist(waybills);
      if (!verify.ok || verify.uncertain) {
        await DelhiveryShipmentManifest.updateOne(
          { _id: manifest._id, lockOwnerToken, manifestStatus: "running" },
          {
            $set: {
              lockExpiresAt: new Date(Date.now() + LOCK_TTL_MS),
              requestSnapshot: {
                shipmentType: type,
                packageCount: type === "MPS" ? packageInputs?.length || 1 : 1,
                attemptWaybills: waybills,
              },
            },
          }
        );
        return manifestFailure(
          verify.message ||
            apiResult.message ||
            "Delhivery did not confirm shipment creation. Try again shortly.",
          { inProgress: true }
        );
      }
      if (verify.allExist) {
        return completeDelhiveryBooking({
          order,
          pickupLocation,
          service,
          pickupDate,
          pickupTime,
          notes,
          type,
          claimedAwbs,
          apiPayload,
          apiResult,
          manifest,
          lockOwnerToken,
        });
      }
      await releaseOrQuarantineFailedManifestAwbs(claimedAwbs, apiResult, {
        verify,
      });
      await finalizeManifestWithLock(manifest._id, lockOwnerToken, {
        ...buildTerminalFailureManifestPatch(
          apiResult.message ||
            "Delhivery shipment was not created after timeout."
        ),
        delhiveryResponse: sanitizeDelhiveryResponseForStorage(apiResult.raw),
      });
      return manifestFailure(
        apiResult.message ||
          "Delhivery did not create this shipment. Please try again."
      );
    }

    if (apiResult.api_error) {
      await releaseOrQuarantineFailedManifestAwbs(claimedAwbs, apiResult);
      const userError = formatDelhiveryUserError(
        { lastError: apiResult.message, delhiveryResponse: apiResult.raw },
        apiResult.message
      );
      await finalizeManifestWithLock(manifest._id, lockOwnerToken, {
        ...buildTerminalFailureManifestPatch(userError),
        httpStatus: apiResult.http_status || null,
        delhiveryResponse: sanitizeDelhiveryResponseForStorage(apiResult.raw),
      });

      return manifestFailure(userError, { error_code: apiResult.error_code });
    }

    const packageResults = apiResult.packages || [];
    const packageConfirm = confirmPackagesInResponse(
      packageResults,
      claimedAwbs
    );

    if (!packageConfirm.ok) {
      const verify = await verifyDelhiveryWaybillsExist(waybills);
      if (verify.ok && verify.allExist) {
        return completeDelhiveryBooking({
          order,
          pickupLocation,
          service,
          pickupDate,
          pickupTime,
          notes,
          type,
          claimedAwbs,
          apiPayload,
          apiResult,
          manifest,
          lockOwnerToken,
        });
      }

      await releaseOrQuarantineFailedManifestAwbs(claimedAwbs, apiResult, {
        verify,
      });
      const unclearMessage =
        packageConfirm.reason === "NO_PACKAGE_RESULTS"
          ? "Delhivery did not confirm shipment creation."
          : `Delhivery did not confirm waybill ${packageConfirm.waybill || ""}.`.trim();
      await finalizeManifestWithLock(manifest._id, lockOwnerToken, {
        ...buildTerminalFailureManifestPatch(unclearMessage),
        delhiveryResponse: sanitizeDelhiveryResponseForStorage(apiResult.raw),
      });
      return manifestFailure(unclearMessage);
    }

    return completeDelhiveryBooking({
      order,
      pickupLocation,
      service,
      pickupDate,
      pickupTime,
      notes,
      type,
      claimedAwbs,
      apiPayload,
      apiResult,
      manifest,
      lockOwnerToken,
    });
  } catch (err) {
    if (claimedAwbs.length) {
      const verify = await verifyDelhiveryWaybillsExist(
        claimedAwbs.map((r) => r.awbNumber)
      );
      if (verify.ok && verify.allExist) {
        try {
          return await completeDelhiveryBooking({
            order,
            pickupLocation,
            service,
            pickupDate,
            pickupTime,
            notes,
            type,
            claimedAwbs,
            apiPayload: apiPayload || {},
            apiResult: {},
            manifest,
            lockOwnerToken,
          });
        } catch {
          // fall through
        }
      }
      await releaseOrQuarantineFailedManifestAwbs(claimedAwbs, apiResult);
    }

    if (lockOwnerToken && manifest?._id) {
      try {
        await finalizeManifestWithLock(manifest._id, lockOwnerToken, {
          ...buildTerminalFailureManifestPatch(
            err.message || "Delhivery shipment failed"
          ),
        });
      } catch {
        // lock lost
      }
    }

    return manifestFailure(err.message || "Delhivery shipment failed", {
      error_code: err.code,
      inProgress: err.code === "LOCK_LOST",
    });
  }
};

module.exports = {
  manifestDelhiveryCodOrder,
};