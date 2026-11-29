const mongoose = require("mongoose");
const Order = require("../../models/upload/order.model");

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildDedupeKey = (order) => {
  const name = String(order.consigneeName || "").trim().toLowerCase();
  const last = String(order.consigneeLastName || "").trim().toLowerCase();
  const phone = String(order.billingPhone || "").trim();
  return `${name}|${last}|${phone}`;
};

const searchOrderCustomers = async (req, res) => {
  try {
    const q = String(req.query.q || req.query.search || "").trim();
    if (q.length < 2) {
      return res.json({ success: true, customers: [] });
    }

    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
    const isAdmin = req.user?.role === "admin";

    let companyID = String(req.user?.companyID || "").trim().toUpperCase();
    if (isAdmin) {
      companyID = String(req.query.companyId || req.query.company_id || "")
        .trim()
        .toUpperCase();
      if (!companyID) {
        return res.status(400).json({
          success: false,
          message: "companyId is required for customer search",
        });
      }
    }

    if (!companyID) {
      return res.status(400).json({
        success: false,
        message: "Company is required for customer search",
      });
    }

    const regex = new RegExp(escapeRegex(q), "i");
    const orders = await Order.find({
      companyID,
      $or: [
        { consigneeName: regex },
        { consigneeLastName: regex },
        { billingPhone: regex },
        { billingAlternatePhone: regex },
        { consigneeEmail: regex },
        { address: regex },
        { destinationCity: regex },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(150)
      .select(
        "consigneeName consigneeLastName billingPhone billingAlternatePhone consigneeEmail address address2 destinationCity destinationState destinationPincode destinationCountry"
      )
      .lean();

    const seen = new Set();
    const customers = [];

    for (const order of orders) {
      const key = buildDedupeKey(order);
      if (!key.replace(/\|/g, "").trim() || seen.has(key)) {
        continue;
      }
      seen.add(key);
      customers.push({
        id: key,
        name: String(order.consigneeName || "").trim(),
        lastName: String(order.consigneeLastName || "").trim(),
        phone: String(order.billingPhone || "").trim(),
        alternatePhone: String(order.billingAlternatePhone || "").trim(),
        email: String(order.consigneeEmail || "").trim(),
        address: String(order.address || "").trim(),
        address2: String(order.address2 || "").trim(),
        city: String(order.destinationCity || "").trim(),
        state: String(order.destinationState || "").trim(),
        pincode: String(order.destinationPincode || "").trim(),
        country: String(order.destinationCountry || "India").trim() || "India",
      });
      if (customers.length >= limit) {
        break;
      }
    }

    return res.json({ success: true, customers });
  } catch (error) {
    console.error("searchOrderCustomers:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to search customers",
    });
  }
};

module.exports = searchOrderCustomers;