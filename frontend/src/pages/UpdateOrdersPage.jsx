import { useState, useEffect, useMemo, useCallback } from "react";
import { useSelector } from "react-redux";
import {
  Search,
  Calendar,
  User,
  Copy,
  Edit3,
  ArrowLeft,
  X,
  Package,
  AlertCircle,
  CheckCircle,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { getCompanySelector } from "../api/companyAPI";
import { getOrdersByCompany, updateOrder, updateOrderWalletFields } from "../api/ordersAPI";
import { getProducts } from "../api/productsAPI";
import { canAccess, hasGlobalDataAccess } from "../utils/permissions";
import {
  formatDisplayDate,
  toDateInputValue,
  startOfDayIST,
  endOfDayIST,
} from "../utils/dateTime";
import ReversePickupRouteCell from "../components/ReversePickupRouteCell";
import OrderTracker from "../components/OrderTracker";
import OrderDateRangePicker from "../components/OrderDateRangePicker";
import { getTrackingByOrderId } from "../api/trackingAPI";
import {
  getOrderPartySections,
  formatPartyFullAddress,
} from "../utils/reversePickupOrderDisplay";

const EMPTY_ITEM = {
  name: "",
  sku: "",
  units: 1,
  selling_price: 0,
  discount: 0,
  tax: 0,
  hsn: "",
};

const SHIPPING_STATUS_OPTIONS = [
  "Pending",
  "Booked",
  "Shipped",
  "In Transit",
  "Out For Delivery",
  "Delivered",
  "Cancelled",
  "RTO",
  "Returned",
  "Exchange",
  "Delayed",
  "Undelivered",
];

const PICKUP_STATUS_OPTIONS = [
  "Pending",
  "Scheduled",
  "Failed",
  "Completed",
  "Cancelled",
];

/** Non-admin users may only update orders while shipping is still Pending. */
const USER_EDITABLE_SHIPPING_STATUSES = ["Pending", "Booked"];

const isOrderEditableByRole = (order, canEdit, isGlobalAdmin = false) => {
  if (!canEdit) return false;
  if (isGlobalAdmin) return true;
  const status = order?.shipping?.shippingStatus || "Pending";
  return USER_EDITABLE_SHIPPING_STATUSES.includes(status);
};

const calculateItemsSubTotal = (orderItems = []) => {
  const itemsTotal = orderItems.reduce((sum, item) => {
    const qty = Number(item.units) || 0;
    const price = Number(item.selling_price) || 0;
    const discount = Number(item.discount) || 0;
    const tax = Number(item.tax) || 0;
    const taxable = price * qty - discount;
    return sum + taxable + taxable * (tax / 100);
  }, 0);

  return Number(itemsTotal.toFixed(2));
};

const calculateInvoiceValue = (formData) =>
  Number(
    (
      calculateItemsSubTotal(formData.order_items || []) +
      Number(formData.shipping_charges || 0) +
      Number(formData.giftwrap_charges || 0) +
      Number(formData.transaction_charges || 0)
    ).toFixed(2)
  );

const resolveCompanyOrdersSearch = (searchQuery) => {
  const term = String(searchQuery || "").trim();
  if (!term) return { search: undefined, searchType: undefined };

  if (term.startsWith("#")) {
    const orderId = term.replace(/^#+/, "").trim();
    if (!orderId) return { search: undefined, searchType: undefined };
    return { search: orderId, searchType: "order_id" };
  }

  if (/^ORD\d+$/i.test(term)) {
    return { search: term, searchType: "order_id" };
  }

  if (/^\d{10}$/.test(term)) {
    return { search: term, searchType: "phone" };
  }

  return { search: term };
};

const parseSearchDateRange = (term) => {
  const trimmed = String(term || "").trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const start = startOfDayIST(trimmed);
    const end = endOfDayIST(trimmed);
    if (start && end) {
      return { start: start.getTime(), end: end.getTime() };
    }
  }

  const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (ddmmyyyy) {
    const [, day, month, year] = ddmmyyyy;
    const start = startOfDayIST(`${year}-${month}-${day}`);
    const end = endOfDayIST(`${year}-${month}-${day}`);
    if (start && end) {
      return { start: start.getTime(), end: end.getTime() };
    }
  }

  return null;
};

const orderMatchesSearch = (order, query) => {
  const q = String(query || "").trim();
  if (!q) return true;

  const dateRange = parseSearchDateRange(q);
  if (dateRange) {
    if (!order.orderDate) return false;
    const orderTime = new Date(order.orderDate).getTime();
    return orderTime >= dateRange.start && orderTime <= dateRange.end;
  }

  const lowerQ = q.toLowerCase();
  const skuMatch = (order.orderItems || []).some((item) =>
    item.sku?.toLowerCase().includes(lowerQ)
  );

  return (
    order.externalOrderId?.toLowerCase().includes(lowerQ) ||
    String(order._id || "").toLowerCase().includes(lowerQ) ||
    order.consigneeName?.toLowerCase().includes(lowerQ) ||
    order.consigneeLastName?.toLowerCase().includes(lowerQ) ||
    order.billingPhone?.includes(q) ||
    order.billingAlternatePhone?.includes(q) ||
    order.shipping?.awbNumber?.toLowerCase().includes(lowerQ) ||
    skuMatch
  );
};

const orderMatchesDateRange = (order, from, to) => {
  if (!from && !to) return true;
  if (!order.orderDate) return false;

  const orderTime = startOfDayIST(order.orderDate)?.getTime();
  if (from) {
    const fromTime = startOfDayIST(from)?.getTime();
    if (orderTime < fromTime) return false;
  }
  if (to) {
    const toTime = endOfDayIST(to)?.getTime();
    const orderEndTime = new Date(order.orderDate).getTime();
    if (orderEndTime > toTime) return false;
  }

  return true;
};

const buildUpdatePayload = (formData) => ({
  order_id: formData.order_id,
  order_date: formData.order_date || undefined,
  pickup_location: formData.pickup_location,
  comment: formData.comment,

  billing_customer_name: formData.billing_customer_name,
  billing_last_name: formData.billing_last_name,
  billing_address: formData.billing_address,
  billing_address_2: formData.billing_address_2,
  billing_city: formData.billing_city,
  billing_state: formData.billing_state,
  billing_country: formData.billing_country,
  billing_pincode: formData.billing_pincode,
  billing_email: formData.billing_email,
  billing_phone: formData.billing_phone,
  billing_alternate_phone: formData.billing_alternate_phone,

  payment_method: formData.payment_method,

  shipping_charges: Number(formData.shipping_charges || 0),
  giftwrap_charges: Number(formData.giftwrap_charges || 0),
  transaction_charges: Number(formData.transaction_charges || 0),
  total_discount: Number(formData.total_discount || 0),

  invoice_no: formData.invoice_no || "",
  invoice_value: Number(formData.invoice_value),

  weight: Number(formData.weight || 0),
  length: Number(formData.length || 0),
  breadth: Number(formData.breadth || 0),
  height: Number(formData.height || 0),
  no_of_boxes:
    formData.no_of_boxes !== undefined && String(formData.no_of_boxes).trim() !== ""
      ? Number(formData.no_of_boxes)
      : 1,

  order_items: (formData.order_items || []).map((item) => ({
    name: item.name?.trim(),
    sku: item.sku?.trim() || "",
    units: Number(item.units) || 1,
    selling_price: Number(item.selling_price) || 0,
    discount: Number(item.discount) || 0,
    tax: Number(item.tax) || 0,
    hsn: item.hsn?.trim() || "",
  })),

  shipping_status: formData.shipping_status,
  awb_number: formData.awb_number,
  pickup_date: formData.pickup_date || "",
  pickup_time: formData.pickup_time || "",
  pickup_status: formData.pickup_status,
  courier_name: formData.courier_name,
  ...(formData.shipping_status_remark
    ? { shipping_status_remark: String(formData.shipping_status_remark).trim() }
    : {}),
});

const UpdateOrdersPage = () => {
  const { user } = useSelector((state) => state.auth);
  const canWrite = canAccess(user, "orderUpdateManagement", "write");
  const isGlobalAdmin = hasGlobalDataAccess(user);

  // State Management
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [orders, setOrders] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [shippingStatusFilter, setShippingStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [ordersPerPage, setOrdersPerPage] = useState(20);
  const [pagination, setPagination] = useState({
    total: 0,
    total_pages: 1,
  });

  // Modal & Form State
  const [editingOrder, setEditingOrder] = useState(null);
  const [formData, setFormData] = useState({});
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState({ type: "", text: "" });
  const [products, setProducts] = useState([]);
  const [productSearch, setProductSearch] = useState("");
  const [trackingHistory, setTrackingHistory] = useState([]);
  const [trackingLoading, setTrackingLoading] = useState(false);

  const previewSubTotal = useMemo(
    () => calculateItemsSubTotal(formData.order_items || []),
    [formData.order_items]
  );

  const previewInvoiceValue = useMemo(
    () => calculateInvoiceValue(formData),
    [formData]
  );

  useEffect(() => {
    const fetchCompanies = async () => {
      setLoading(true);
  
      try {
        const data = await getCompanySelector();
  
        if (!data.success) {
          throw new Error(data.message || "Failed to fetch companies");
        }
  
        setCompanies(data.companies || []);
      } catch (err) {
        console.error("Failed to fetch companies:", err);
  
        setMessage({
          type: "error",
          text: err.message || "Failed to load companies",
        });
      } finally {
        setLoading(false);
      }
    };
  
    fetchCompanies();
  }, []);

  useEffect(() => {
    if (!editingOrder || !selectedCompany) return undefined;

    const timer = setTimeout(async () => {
      try {
        const res = await getProducts({
          search: productSearch || undefined,
          companyId: editingOrder.companyID || selectedCompany.companyID,
        });

        if (res.success) {
          setProducts(res.products || []);
        }
      } catch (error) {
        console.error("Failed to load products:", error);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [editingOrder, productSearch, selectedCompany]);

  const loadOrderTrackingHistory = useCallback(async (order, externalOrderId, forceFetch = false) => {
    const fromOrder = order?.shipping?.trackingHistory;
    if (!forceFetch && Array.isArray(fromOrder) && fromOrder.length) {
      setTrackingHistory(fromOrder);
      return;
    }
    if (!externalOrderId) {
      setTrackingHistory([]);
      return;
    }
    setTrackingLoading(true);
    try {
      const res = await getTrackingByOrderId(externalOrderId);
      const activities = res?.tracking_data?.shipment_track_activities || [];
      setTrackingHistory(
        activities.map((item) => ({
          status: item.status,
          location: item.location || "",
          remarks: item.remarks || "",
          failureReason: item.failure_reason || "",
          eventTime: item.eventTime || item.date,
        }))
      );
    } catch (error) {
      console.error("Failed to load status history:", error);
      setTrackingHistory([]);
    } finally {
      setTrackingLoading(false);
    }
  }, []);

  const fetchCompanyOrders = useCallback(async () => {
    if (!selectedCompany?.companyID) return;

    setLoading(true);
    setMessage({ type: "", text: "" });

    try {
      const searchParams = resolveCompanyOrdersSearch(searchQuery);
      const data = await getOrdersByCompany(selectedCompany.companyID, {
        page: currentPage,
        perPage: ordersPerPage,
        paymentMethod: paymentFilter,
        shippingStatus: shippingStatusFilter,
        from: fromDate || undefined,
        to: toDate || undefined,
        search: searchParams.search,
        searchType: searchParams.searchType,
      });

      if (!data.success) {
        throw new Error(data.message || "Failed to fetch orders");
      }

      setOrders(data.orders || []);
      setPagination(data.meta?.pagination || { total: 0, total_pages: 1 });
    } catch (err) {
      console.error("Failed to fetch company orders:", err);
      setMessage({
        type: "error",
        text: err.message || "Failed to load orders",
      });
      setOrders([]);
      setPagination({ total: 0, total_pages: 1 });
    } finally {
      setLoading(false);
    }
  }, [
    selectedCompany,
    currentPage,
    ordersPerPage,
    paymentFilter,
    shippingStatusFilter,
    fromDate,
    toDate,
    searchQuery,
  ]);

  const handleSelectCompany = (company) => {
    setSelectedCompany(company);
    setOrders([]);
    setSearchQuery("");
    setFromDate("");
    setToDate("");
    setPaymentFilter("all");
    setCurrentPage(1);
    setOrdersPerPage(20);
  };

  useEffect(() => {
    if (!selectedCompany) return undefined;

    const timer = setTimeout(() => {
      fetchCompanyOrders();
    }, searchQuery.trim() ? 300 : 0);

    return () => clearTimeout(timer);
  }, [selectedCompany, fetchCompanyOrders, searchQuery]);

  // Open Edit Modal with Pre-filled Form
  const handleOpenEditModal = (order) => {
    if (!isOrderEditableByRole(order, canWrite, isGlobalAdmin)) {
      setMessage({
        type: "error",
        text: "This order can no longer be edited because it has been booked or shipped.",
      });
      return;
    }

    setEditingOrder(order);
    setProductSearch("");
    setProducts([]);
    setTrackingHistory([]);
    loadOrderTrackingHistory(order, order.externalOrderId);
    setFormData({
      order_id: order.externalOrderId,
      company_id: order.companyID || selectedCompany?.companyID || "",
    
      order_date: order.orderDate
        ? toDateInputValue(order.orderDate)
        : "",
    
      pickup_location: order.shipping?.pickupLocation || "",
      comment: order.comment || "",

      shipping_status: order.shipping?.shippingStatus || "Pending",
      shipping_status_remark: "",
      awb_number: order.shipping?.awbNumber || "",
      pickup_date: order.shipping?.pickupDate
        ? toDateInputValue(order.shipping.pickupDate)
        : "",
      pickup_time: order.shipping?.pickupTime || "",
      pickup_status: order.shipping?.pickupStatus || "Pending",
      courier_name: order.shipping?.courierName || "",
    
      billing_customer_name: order.consigneeName || "",
      billing_last_name: order.consigneeLastName || "",
    
      billing_address: order.address || "",
      billing_address_2: order.address2 || "",
    
      billing_city: order.destinationCity || "",
      billing_state: order.destinationState || "",
      billing_country: order.destinationCountry || "India",
      billing_pincode: order.destinationPincode || "",
    
      billing_email: order.consigneeEmail || "",
      billing_phone: order.billingPhone || "",
      billing_alternate_phone: order.billingAlternatePhone || "",
    
      payment_method: order.paymentMethod || "COD",
    
      sub_total: calculateItemsSubTotal(
        order.orderItems?.map((item) => ({
          units: item.units ?? 1,
          selling_price: item.sellingPrice ?? 0,
          discount: item.discount ?? 0,
          tax: item.tax ?? 0,
        })) || []
      ),
      shipping_charges: order.shippingCharges ?? 0,
      giftwrap_charges: order.giftwrapCharges ?? 0,
      transaction_charges: order.transactionCharges ?? 0,
      total_discount: order.totalDiscount ?? 0,

      invoice_no: order.invoiceNo || "",
      invoice_value:
        order.invoiceValue !== undefined && order.invoiceValue !== null
          ? order.invoiceValue
          : "",

      weight: order.weight ?? order.actualWeight ?? 0,
      oda_charge: order.odaCharge ?? 0,
      service_type:
        order.shipping?.serviceType === "air"
          ? "AIR"
          : order.shipping?.serviceType === "prime"
            ? "Prime"
            : "SUR",
      length: order.length ?? 0,
      breadth: order.breadth ?? 0,
      height: order.height ?? 0,
      no_of_boxes: order.noOfBoxes ?? 1,
      delivery_attempts: (order.shipping?.deliveryAttemptHistory || []).map((attempt) => ({
        attempt_number: attempt.attemptNumber,
        status: attempt.status,
        failure_reason: attempt.failureReason || "",
      })),
    
      order_items: order.orderItems
        ? order.orderItems.map((item) => ({
            name: item.name || "",
            sku: item.sku || "",
            units: item.units ?? 1,
            selling_price: item.sellingPrice ?? 0,
            discount: item.discount ?? 0,
            tax: item.tax ?? 0,
            hsn: item.hsn || "",
          }))
        : [],
    });
  };

  // Handle Form Change
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // Handle Item Changes
  const handleItemChange = (index, field, value) => {
    const updatedItems = [...formData.order_items];
    updatedItems[index][field] = value;
    const nextSubTotal = calculateItemsSubTotal(updatedItems);
    setFormData((prev) => ({
      ...prev,
      order_items: updatedItems,
      sub_total: nextSubTotal,
    }));
  };

  const addItem = () => {
    setFormData((prev) => ({
      ...prev,
      order_items: [...(prev.order_items || []), { ...EMPTY_ITEM }],
    }));
  };

  const removeItem = (index) => {
    const updatedItems = (formData.order_items || []).filter((_, itemIndex) => itemIndex !== index);
    setFormData((prev) => ({
      ...prev,
      order_items: updatedItems,
      sub_total: calculateItemsSubTotal(updatedItems),
    }));
  };

  const addProductToItems = (product) => {
    setFormData((prev) => {
      const nextItems = [
        ...(prev.order_items || []),
        {
          name: product.name || "",
          sku: product.sku || "",
          units: product.defaultUnits || 1,
          selling_price: product.sellingPrice || 0,
          discount: product.discount || 0,
          tax: product.tax || 0,
          hsn: product.hsn || "",
        },
      ];

      return {
        ...prev,
        order_items: nextItems,
        sub_total: calculateItemsSubTotal(nextItems),
        weight:
          Number(prev.weight || 0) +
          Number(product.weight || 0) * Number(product.defaultUnits || 1),
        length: Math.max(Number(prev.length || 0), Number(product.length || 0)),
        breadth: Math.max(Number(prev.breadth || 0), Number(product.breadth || 0)),
        height: Math.max(
          Number(prev.height || 0),
          Number(product.height || 0) * Number(product.defaultUnits || 1)
        ),
      };
    });
    setProductSearch("");
  };

  // Submit Updated Order to Backend Controller
  const handleSubmitUpdate = async (e) => {
    e.preventDefault();
    setMessage({ type: "", text: "" });

    if (!isOrderEditableByRole(editingOrder, canWrite, isGlobalAdmin)) {
      setMessage({
        type: "error",
        text: "This order can no longer be edited because it has been booked or shipped.",
      });
      return;
    }

    const boxes = Number(formData.no_of_boxes);
    if (
      formData.no_of_boxes !== undefined &&
      String(formData.no_of_boxes).trim() !== "" &&
      (!Number.isFinite(boxes) || boxes <= 0)
    ) {
      setMessage({
        type: "error",
        text: "No. of Boxes must be a valid positive number.",
      });
      return;
    }

    if (!/^\d{10}$/.test(String(formData.billing_phone || "").replace(/\D/g, ""))) {
      setMessage({
        type: "error",
        text: "Customer phone number must be exactly 10 digits.",
      });
      return;
    }

    const invoiceVal = Number(formData.invoice_value);
    if (
      formData.invoice_value === undefined ||
      formData.invoice_value === null ||
      String(formData.invoice_value).trim() === "" ||
      !Number.isFinite(invoiceVal) ||
      invoiceVal < 0
    ) {
      setMessage({
        type: "error",
        text: "Invoice value is required and must be a valid non-negative number.",
      });
      return;
    }

    const payload = buildUpdatePayload(formData);
    if (isGlobalAdmin) {
      payload.delivery_attempts = formData.delivery_attempts || [];
    }

    try {
      setIsSubmitting(true);
      const shippingStatus =
        editingOrder?.shipping?.shippingStatus || "Pending";
      const walletOnlyUpdate = shippingStatus === "Booked" && !isGlobalAdmin;

      let data = { success: true };

      try {
        await updateOrderWalletFields({
          order_id: formData.order_id,
          weight: formData.weight,
          length: formData.length,
          breadth: formData.breadth,
          height: formData.height,
          oda_charge: formData.oda_charge,
          service_type: formData.service_type,
        });
      } catch (walletError) {
        setMessage({
          type: "error",
          text: walletError.message || "Wallet charge update failed. Order was not saved.",
        });
        setIsSubmitting(false);
        return;
      }

      if (!walletOnlyUpdate) {
        data = await updateOrder(payload);
      }

      if (data.success) {
        setMessage({
          type: "success",
          text: "Order updated successfully!",
        });

        setFormData((prev) => ({ ...prev, shipping_status_remark: "" }));
        await loadOrderTrackingHistory(null, formData.order_id, true);
        fetchCompanyOrders();

        setOrders((prev) =>
          prev.map((o) =>
            o.externalOrderId === formData.order_id
              ? {
                  ...o,
                  orderDate: formData.order_date,
                  comment: formData.comment,
                  invoiceValue: data.invoice_value ?? o.invoiceValue,
                  invoiceNo: formData.invoice_no ?? "",
                  subTotal: data.sub_total ?? previewSubTotal,
                  shipping: {
                    ...(o.shipping || {}),
                    pickupLocation: formData.pickup_location,
                    shippingCharges: Number(formData.shipping_charges),
                    totalWeight: Number(formData.weight),
                    shippingStatus:
                      data.shipping_status ?? formData.shipping_status,
                    awbNumber: data.awb_number ?? formData.awb_number,
                    pickupDate: formData.pickup_date || o.shipping?.pickupDate,
                    pickupTime: data.pickup_time ?? formData.pickup_time,
                    pickupStatus: data.pickup_status ?? formData.pickup_status,
                    courierName: data.courier_name ?? formData.courier_name,
                  },
  
                  consigneeName: formData.billing_customer_name,
                  consigneeLastName: formData.billing_last_name,
  
                  address: formData.billing_address,
                  address2: formData.billing_address_2,
  
                  destinationCity: formData.billing_city,
                  destinationState: formData.billing_state,
                  destinationCountry: formData.billing_country,
                  destinationPincode: formData.billing_pincode,
  
                  consigneeEmail: formData.billing_email,
                  billingPhone: formData.billing_phone,
                  billingAlternatePhone:
                    formData.billing_alternate_phone,
  
                  paymentMethod: formData.payment_method,

                  shippingCharges: Number(formData.shipping_charges),
                  giftwrapCharges: Number(formData.giftwrap_charges),
                  transactionCharges: Number(
                    formData.transaction_charges
                  ),
                  totalDiscount: Number(formData.total_discount),
  
                  weight: Number(formData.weight),
                  length: Number(formData.length),
                  breadth: Number(formData.breadth),
                  height: Number(formData.height),
                  noOfBoxes: data.no_of_boxes ?? (Number(formData.no_of_boxes) || 1),
  
                  orderItems: formData.order_items?.map((item) => ({
                    name: item.name,
                    sku: item.sku,
                    units: Number(item.units),
                    sellingPrice: Number(item.selling_price),
                    discount: Number(item.discount),
                    tax: Number(item.tax),
                    hsn: item.hsn,
                  })),
                }
              : o
          )
        );
  
        setTimeout(() => {
          setEditingOrder(null);
        }, 1200);
      } else {
        setMessage({
          type: "error",
          text: data.message || "Failed to update order.",
        });
      }
    } catch (err) {
      console.error("Update order failed:", err);

      setMessage({
        type: "error",
        text: err.message || "Server error occurred.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
  };

  const clearFilters = () => {
    setSearchQuery("");
    setFromDate("");
    setToDate("");
    setPaymentFilter("all");
    setShippingStatusFilter("ALL");
    setCurrentPage(1);
  };

  const totalPages = pagination.total_pages || 1;
  const totalOrders = pagination.total || 0;
  const indexOfFirstOrder =
    totalOrders === 0 ? 0 : (currentPage - 1) * ordersPerPage + 1;
  const indexOfLastOrder = Math.min(currentPage * ordersPerPage, totalOrders);

  return (
    <div className="w-full min-h-full max-w-full overflow-x-hidden bg-slate-50/50 p-3 sm:p-6 text-slate-800">
      {/* SECTION 1: ACCOUNT MANAGEMENT VIEW */}
      {!selectedCompany ? (
        <div className="max-w-5xl mx-auto mt-10">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-slate-900">Order Update Management</h1>
            <p className="text-sm text-slate-500 mt-1">
              Select a company to view and update that company's orders.
            </p>
          </div>

          {loading ? (
            <div className="text-center py-12 text-slate-400 font-medium">
              Loading companies...
            </div>
          ) : (
          <div className="bg-white border border-slate-200/80 rounded-3xl shadow-sm overflow-hidden">
            <div className="divide-y divide-slate-100">
              {companies.map((company) => (
                <div
                  key={company.companyID || company._id}
                  onClick={() => handleSelectCompany(company)}
                  className="flex items-center justify-between p-5 hover:bg-slate-50/80 cursor-pointer transition-colors group"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors">
                      <User size={22} />
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                        {company.companyName}
                      </h3>
                      <p className="text-xs text-slate-400 font-medium">{company.companyID}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wider bg-slate-100 text-slate-600">
                    {company.userCount || 0} users
                  </span>
                </div>
              ))}
            </div>
          </div>
          )}
        </div>
      ) : (
        /* SECTION 2: USER ORDERS VIEW */
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header & Back Button */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setSelectedCompany(null)}
              className="flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-indigo-600 bg-white border border-slate-200 px-4 py-2 rounded-xl shadow-sm transition"
            >
              <ArrowLeft size={16} /> Back to Companies
            </button>
            <div className="text-right">
              <span className="text-xs font-semibold uppercase text-slate-400 tracking-wider">
                Selected Company
              </span>
              <h2 className="text-lg font-bold text-slate-800">{selectedCompany.companyName}</h2>
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div className="bg-white border border-slate-200/80 p-3 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
            <div className="flex-1 min-w-[280px] relative">
              <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by Order ID, Customer, Phone, SKU, AWB..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200/60 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <OrderDateRangePicker
                fromDate={fromDate}
                toDate={toDate}
                onChange={({ from, to }) => {
                  setFromDate(from || "");
                  setToDate(to || "");
                  setCurrentPage(1);
                }}
              />

              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/60 px-3 py-2 rounded-xl">
                <span>Payment:</span>
                <select
                  value={paymentFilter}
                  onChange={(e) => {
                    setPaymentFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent focus:outline-none text-slate-700 font-medium"
                >
                  <option value="all">All</option>
                  <option value="Prepaid">Prepaid</option>
                  <option value="COD">COD</option>
                </select>
              </div>

              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200/60 px-3 py-2 rounded-xl">
                <span>Status:</span>
                <select
                  value={shippingStatusFilter}
                  onChange={(e) => {
                    setShippingStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent focus:outline-none text-slate-700 font-medium max-w-[11rem]"
                >
                  <option value="ALL">All Statuses</option>
                  {SHIPPING_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </div>

              {(searchQuery ||
                fromDate ||
                toDate ||
                paymentFilter !== "all" ||
                shippingStatusFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-xl transition-colors"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* Orders Table */}
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50/60 border-b border-slate-200 text-slate-500 uppercase text-[11px] tracking-wider font-semibold">
                  <tr>
                    <th className="p-4 w-8">
                      <input type="checkbox" className="rounded border-slate-300" />
                    </th>
                    <th className="p-4">Order ID & Info</th>
                    <th className="p-4">Order Items</th>
                    <th className="p-4">Route</th>
                    <th className="p-4">AWB No.</th>
                    <th className="p-4 text-center">Status & Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="p-8 text-center text-slate-400">
                        No orders found.
                      </td>
                    </tr>
                  ) : (
                    orders.map((order) => {
                        const shippingStatus = order.shipping?.shippingStatus || "Pending";
                        const isEditable = isOrderEditableByRole(order, canWrite, isGlobalAdmin);
                        const parties = getOrderPartySections(order);
                      return (
                        <tr
                          key={order.externalOrderId}
                          className={`hover:bg-slate-50/50 transition ${
                            isEditable ? "cursor-pointer" : ""
                          }`}
                          onClick={() => isEditable && handleOpenEditModal(order)}
                          title={isEditable ? "Click to edit order" : undefined}
                        >
                          <td className="p-4" onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" className="rounded border-slate-300" />
                          </td>

                          {/* Order ID & Info */}
                          <td className="p-4 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 text-sm">
                                #{order.externalOrderId}
                              </span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyToClipboard(order.externalOrderId);
                                }}
                                className="text-slate-400 hover:text-slate-600 bg-slate-100 p-1 rounded-md text-[10px] flex items-center gap-1"
                              >
                                <Copy size={11} /> Copy
                              </button>
                            </div>
                            <div className="text-slate-500 space-y-0.5 font-medium">
                            <p className="flex items-center gap-1">
  <Calendar size={12} className="text-slate-400" /> Order Date:{" "}
  {formatDisplayDate(order.orderDate)}
</p>
<p className="flex items-center gap-1">
  <Package size={12} className="text-slate-400" /> Pickup Date:{" "}
  <span className="text-indigo-600 font-semibold">
    {formatDisplayDate(order.shipping?.pickupDate)}
  </span>
</p>
                              <p className="flex items-center gap-1">
                                Payment:{" "}
                                <span className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-semibold text-[10px]">
                                  {order.paymentMethod}
                                </span>
                              </p>
                            </div>
                          </td>

                          {/* Order Items */}
                          <td className="p-4 space-y-1 max-w-[200px]">
                            {order.orderItems?.map((item, idx) => (
                              <div key={idx} className="font-medium text-slate-800 truncate">
                                {item.name} <span className="text-slate-400">(x{item.units})</span>
                              </div>
                            ))}
                            <p className="text-slate-400 font-medium">
                              Weight: <span className="text-slate-600">{order.weight} kg</span>
                              {" · "}
                              Boxes: <span className="text-slate-600">{order.noOfBoxes || 1}</span>
                            </p>
                          </td>

                          {/* Route */}
                          <td className="p-4">
                            <ReversePickupRouteCell
                              fromName={parties.pickup.name}
                              fromAddress={formatPartyFullAddress(parties.pickup)}
                              toName={parties.delivery.name}
                              toAddress={formatPartyFullAddress(parties.delivery)}
                            />
                          </td>

                          {/* AWB No */}
                          <td className="p-4 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-indigo-900">{order.shipping?.awbNumber || "-"}</span>
                              {order.shipping?.awbNumber && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyToClipboard(order.shipping.awbNumber);
                                  }}
                                  className="text-slate-400 hover:text-slate-600 bg-slate-100 p-1 rounded text-[10px]"
                                >
                                  <Copy size={11} /> Copy
                                </button>
                              )}
                            </div>
                            <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                              {order.shipping?.courierName || "-"}
                            </p>
                          </td>

                          {/* Actions */}
                          <td className="p-4 text-center space-y-2">
                            <span
                              className={`inline-block px-3 py-1 rounded-full text-[11px] font-semibold ${
                                shippingStatus === "Delivered"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : shippingStatus === "In Transit"
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {shippingStatus}
                            </span>

                            <div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isEditable) handleOpenEditModal(order);
                                }}
                                disabled={!isEditable}
                                title={
                                  isEditable
                                    ? "Edit order"
                                    : "Orders can only be edited before they are booked"
                                }
                                className={`mt-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-sm transition ${
                                  isEditable
                                    ? "bg-indigo-600 text-white hover:bg-indigo-700"
                                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
                                }`}
                              >
                                <Edit3 size={12} /> Edit Order
                              </button>
                              {!isEditable && !canWrite && (
                                <p className="text-[10px] text-slate-400 mt-1 max-w-[140px] mx-auto leading-snug">
                                  Booked or shipped — editing disabled
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row justify-between items-center bg-white border border-slate-200/80 p-4 rounded-2xl gap-4 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-slate-500">Rows per page:</span>
              <select
                value={ordersPerPage}
                onChange={(e) => {
                  setOrdersPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs rounded-lg py-1.5 px-2.5 focus:outline-none cursor-pointer"
              >
                <option value={20}>20 Rows</option>
                <option value={25}>25 Rows</option>
                <option value={50}>50 Rows</option>
                <option value={100}>100 Rows</option>
              </select>
              <span className="text-xs text-slate-400">
                Showing {totalOrders > 0 ? indexOfFirstOrder : 0} - {indexOfLastOrder} of {totalOrders} orders
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-xs font-bold text-slate-600 px-2">
                Page {currentPage}{" "}
                <span className="text-slate-400 font-medium">/ {totalPages}</span>
              </span>
              <button
                type="button"
                onClick={() =>
                  setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                }
                disabled={currentPage === totalPages || totalOrders === 0}
                className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: EDIT ORDER MODAL */}
      {editingOrder && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-3xl shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Update Order #{formData.order_id}
                </h3>
                <p className="text-xs text-slate-400">
                  Status: <span className="font-semibold text-amber-600">{editingOrder.shipping?.shippingStatus || "Not Shipped"}</span>
                </p>
              </div>
              <button
                onClick={() => setEditingOrder(null)}
                className="text-slate-400 hover:text-slate-600 bg-slate-100 p-2 rounded-full"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmitUpdate} className="p-6 space-y-6">
              {message.text && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                    message.type === "success"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                  }`}
                >
                  {message.type === "success" ? <CheckCircle size={16} /> : <AlertCircle size={16} />}
                  {message.text}
                </div>
              )}

              {/* Order Details */}
<div>
  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
    Order Details
  </h4>

  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">

    <div>
      <label className="block text-slate-600 font-medium mb-1">
        Order Date
      </label>

      <input
        type="date"
        name="order_date"
        value={formData.order_date || ""}
        onChange={handleChange}
        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
      />
    </div>

    <div>
      <label className="block text-slate-600 font-medium mb-1">
        Pickup Location
      </label>

      <input
        type="text"
        name="pickup_location"
        value={formData.pickup_location || ""}
        onChange={handleChange}
        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
      />
    </div>

    <div className="sm:col-span-2">
      <label className="block text-slate-600 font-medium mb-1">
        Comment
      </label>

      <textarea
        name="comment"
        value={formData.comment || ""}
        onChange={handleChange}
        rows={2}
        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
      />
    </div>

  </div>
</div>

              {/* Customer & Billing Details */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  Customer & Shipping Address
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">First Name</label>
                    <input
                      type="text"
                      name="billing_customer_name"
                      value={formData.billing_customer_name}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Last Name</label>
                    <input
                      type="text"
                      name="billing_last_name"
                      value={formData.billing_last_name}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 font-medium mb-1">Address Line 1</label>
                    <input
                      type="text"
                      name="billing_address"
                      value={formData.billing_address}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 font-medium mb-1">Address Line 2</label>
                    <input
                      type="text"
                      name="billing_address_2"
                      value={formData.billing_address_2}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">City</label>
                    <input
                      type="text"
                      name="billing_city"
                      value={formData.billing_city}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">State</label>
                    <input
                      type="text"
                      name="billing_state"
                      value={formData.billing_state}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
  <label className="block text-slate-600 font-medium mb-1">
    Country
  </label>

  <input
    type="text"
    name="billing_country"
    value={formData.billing_country || ""}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
<div>
  <label className="block text-slate-600 font-medium mb-1">
    Email
  </label>

  <input
    type="email"
    name="billing_email"
    value={formData.billing_email || ""}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
<div>
  <label className="block text-slate-600 font-medium mb-1">
    Alternate Phone
  </label>

  <input
    type="text"
    name="billing_alternate_phone"
    value={formData.billing_alternate_phone || ""}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Pincode</label>
                    <input
                      type="text"
                      name="billing_pincode"
                      value={formData.billing_pincode}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Phone</label>
                    <input
                      type="text"
                      name="billing_phone"
                      value={formData.billing_phone}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                </div>
              </div>

              {/* Shipping & Logistics */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  Shipping & Logistics
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      Shipping Status
                    </label>
                    <select
                      name="shipping_status"
                      value={formData.shipping_status || "Pending"}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    >
                      {SHIPPING_STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                  {isGlobalAdmin && (
                    <div className="sm:col-span-2">
                      <label className="block text-slate-600 font-medium mb-1">
                        Remark (saved with status update)
                      </label>
                      <input
                        type="text"
                        name="shipping_status_remark"
                        value={formData.shipping_status_remark || ""}
                        onChange={handleChange}
                        placeholder="Optional reason for this status"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      Pickup Status
                    </label>
                    <select
                      name="pickup_status"
                      value={formData.pickup_status || "Pending"}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    >
                      {PICKUP_STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      AWB Number
                    </label>
                    <input
                      type="text"
                      name="awb_number"
                      value={formData.awb_number || ""}
                      onChange={handleChange}
                      placeholder="Enter AWB number"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      Courier Name
                    </label>
                    <input
                      type="text"
                      name="courier_name"
                      value={formData.courier_name || ""}
                      onChange={handleChange}
                      placeholder="Courier name"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      Pickup Date
                    </label>
                    <input
                      type="date"
                      name="pickup_date"
                      value={formData.pickup_date || ""}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">
                      Pickup Time
                    </label>
                    <input
                      type="time"
                      name="pickup_time"
                      value={formData.pickup_time || ""}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                </div>
                {(trackingLoading || trackingHistory.length > 0 || formData.awb_number) && (
                  <div className="mt-4">
                    {trackingLoading ? (
                      <p className="text-xs text-slate-400">Loading status history...</p>
                    ) : (
                      <OrderTracker
                        awbNumber={formData.awb_number || ""}
                        currentStatus={formData.shipping_status || "Pending"}
                        trackingHistory={trackingHistory}
                        courierName={formData.courier_name}
                      />
                    )}
                  </div>
                )}
                {isGlobalAdmin && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-slate-600 font-medium">Delivery attempts</label>
                      {canWrite && (
                      <button
                        type="button"
                        className="text-xs font-bold text-indigo-600"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            delivery_attempts: [
                              ...(prev.delivery_attempts || []),
                              {
                                attempt_number: (prev.delivery_attempts || []).length + 1,
                                status: "Failed",
                                failure_reason: "",
                              },
                            ],
                          }))
                        }
                      >
                        Add attempt
                      </button>
                      )}
                    </div>
                    {(formData.delivery_attempts || []).map((attempt, index) => (
                      <div key={index} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="number"
                          min="1"
                          value={attempt.attempt_number}
                          readOnly={!canWrite}
                          onChange={(e) => {
                            const next = [...(formData.delivery_attempts || [])];
                            next[index] = {
                              ...next[index],
                              attempt_number: Number(e.target.value),
                            };
                            setFormData((prev) => ({ ...prev, delivery_attempts: next }));
                          }}
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                        />
                        <select
                          value={attempt.status}
                          disabled={!canWrite}
                          onChange={(e) => {
                            const next = [...(formData.delivery_attempts || [])];
                            next[index] = { ...next[index], status: e.target.value };
                            setFormData((prev) => ({ ...prev, delivery_attempts: next }));
                          }}
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                        >
                          <option value="In Progress">In Progress</option>
                          <option value="Failed">Failed</option>
                          <option value="Delivered">Delivered</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Failure reason"
                          value={attempt.failure_reason || ""}
                          readOnly={!canWrite}
                          onChange={(e) => {
                            const next = [...(formData.delivery_attempts || [])];
                            next[index] = {
                              ...next[index],
                              failure_reason: e.target.value,
                            };
                            setFormData((prev) => ({ ...prev, delivery_attempts: next }));
                          }}
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Package & Logistics Dimensions */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  Package Dimensions & Pickup
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      name="weight"
                      value={formData.weight}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">No. of Boxes</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      name="no_of_boxes"
                      value={formData.no_of_boxes ?? 1}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Length (cm)</label>
                    <input
                      type="number"
                      name="length"
                      value={formData.length}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Breadth (cm)</label>
                    <input
                      type="number"
                      name="breadth"
                      value={formData.breadth}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Height (cm)</label>
                    <input
                      type="number"
                      name="height"
                      value={formData.height}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">ODA charge (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      name="oda_charge"
                      value={formData.oda_charge ?? 0}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Courier mode</label>
                    <select
                      name="service_type"
                      value={formData.service_type || "SUR"}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    >
                      <option value="SUR">SUR (Surface)</option>
                      <option value="AIR">AIR</option>
                      <option value="Prime">Prime</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Payment & Financials */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                  Payment Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Payment Method</label>
                    <select
                      name="payment_method"
                      value={formData.payment_method}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    >
                      <option value="COD">COD</option>
                      <option value="Prepaid">Prepaid</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Sub Total (₹)</label>
                    <input
                      type="number"
                      name="sub_total"
                      value={previewSubTotal}
                      readOnly
                      className="w-full bg-slate-100 border border-slate-200 rounded-xl p-2.5 text-slate-600 cursor-not-allowed"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Auto-calculated from order items (incl. tax)
                    </p>
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Invoice No</label>
                    <input
                      type="text"
                      name="invoice_no"
                      value={formData.invoice_no || ""}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Invoice Value (₹) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      name="invoice_value"
                      value={formData.invoice_value ?? ""}
                      onChange={handleChange}
                      placeholder="Auto-calculated if blank"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 font-medium mb-1">Shipping Charges (₹)</label>
                    <input
                      type="number"
                      name="shipping_charges"
                      value={formData.shipping_charges}
                      onChange={handleChange}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
                    />
                  </div>
                  <div>
  <label className="block text-slate-600 font-medium mb-1">
    Gift Wrap Charges
  </label>

  <input
    type="number"
    name="giftwrap_charges"
    value={formData.giftwrap_charges ?? 0}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
<div>
  <label className="block text-slate-600 font-medium mb-1">
    Transaction Charges
  </label>

  <input
    type="number"
    name="transaction_charges"
    value={formData.transaction_charges ?? 0}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
<div>
  <label className="block text-slate-600 font-medium mb-1">
    Total Discount
  </label>

  <input
    type="number"
    name="total_discount"
    value={formData.total_discount ?? 0}
    onChange={handleChange}
    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:border-indigo-500"
  />
</div>
                </div>
                <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-600">
                    Estimated Invoice Value
                  </span>
                  <span className="text-sm font-black text-indigo-700">
                    ₹{previewInvoiceValue.toLocaleString("en-IN")}
                  </span>
                </div>
              </div>

              {/* Items Section */}
              <div>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Order Items
                  </h4>
                  <button
                    type="button"
                    onClick={addItem}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700"
                  >
                    <Plus size={14} />
                    Add Item
                  </button>
                </div>

                <div className="mb-4">
                  <label className="block text-slate-600 font-medium mb-1 text-xs">
                    Quick add from catalog
                  </label>
                  <input
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products by name or SKU"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs focus:border-indigo-500"
                  />
                  {products.length > 0 && productSearch.trim() && (
                    <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                      {products.slice(0, 8).map((product) => (
                        <button
                          key={product._id}
                          type="button"
                          onClick={() => addProductToItems(product)}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center justify-between gap-3"
                        >
                          <span className="font-semibold text-slate-700">{product.name}</span>
                          <span className="text-slate-400">{product.sku || "No SKU"}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {formData.order_items?.length === 0 && (
                  <p className="text-xs text-slate-400 italic mb-3">
                    No items yet. Add manually or search the product catalog.
                  </p>
                )}

                {formData.order_items?.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3 bg-slate-50 border border-slate-200/80 rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs mb-2"
                  >
                    <div className="sm:col-span-2">
                      <label className="block text-slate-500 text-[10px]">Item Name</label>
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => handleItemChange(idx, "name", e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
                      />
                    </div>
                    <div className="flex items-end justify-end">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="inline-flex items-center justify-center rounded-lg border border-rose-200 text-rose-500 hover:bg-rose-50 p-2"
                        title="Remove item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div>
                      <label className="block text-slate-500 text-[10px]">SKU</label>
                      <input
                        type="text"
                        value={item.sku}
                        onChange={(e) => handleItemChange(idx, "sku", e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 text-[10px]">Units</label>
                      <input
                        type="number"
                        value={item.units}
                        onChange={(e) => handleItemChange(idx, "units", e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 text-[10px]">Selling Price</label>
                      <input
                        type="number"
                        value={item.selling_price}
                        onChange={(e) => handleItemChange(idx, "selling_price", e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
                      />
                    </div>
                    <div>
  <label className="block text-slate-500 text-[10px]">
    Discount
  </label>

  <input
    type="number"
    value={item.discount}
    onChange={(e) =>
      handleItemChange(idx, "discount", e.target.value)
    }
    className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
  />
</div>
<div>
  <label className="block text-slate-500 text-[10px]">
    Tax
  </label>

  <input
    type="number"
    value={item.tax}
    onChange={(e) =>
      handleItemChange(idx, "tax", e.target.value)
    }
    className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
  />
</div>
<div>
  <label className="block text-slate-500 text-[10px]">
    HSN
  </label>

  <input
    type="text"
    value={item.hsn}
    onChange={(e) =>
      handleItemChange(idx, "hsn", e.target.value)
    }
    className="w-full bg-white border border-slate-200 rounded-lg p-1.5"
  />
</div>
                  </div>
                ))}
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canWrite || isSubmitting}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl shadow-md transition"
                >
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UpdateOrdersPage;