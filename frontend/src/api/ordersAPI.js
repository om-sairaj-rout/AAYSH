import { apiUrl, getApiBase } from "./apiBase.js";

const defaultFetchOptions = {
  credentials: "include",
  cache: "no-store",
};

export const getOrdersByDate = async (
  fromDate,
  toDate,
  { page = 1, perPage = 20, all = false, companyId } = {}
) => {
  const params = new URLSearchParams({
    fromDate,
    toDate,
    page: String(page),
    per_page: String(perPage),
  });

  if (all) {
    params.append("all", "true");
  }

  if (companyId && companyId !== "ALL") {
    params.append("company_id", companyId);
  }

  const res = await fetch(
    apiUrl(`/api/orders/filter?${params.toString()}`),
    {
      method: "GET",
      ...defaultFetchOptions,
    }
  );

  if (!res.ok) {
    const errorData = await res.json();

    throw new Error(
      errorData.message || "Failed to fetch orders"
    );
  }

  return res.json();
};

export const getOrders = async ({
  status,
  statuses,
  from,
  to,
  search,
  searchType,
  paymentMethod,
  pickupLocation,
  courierName,
  forShipments,
  bookedTab,
  companyId,
  page = 1,
  perPage = 20,
} = {}) => {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });

  if (status) {
    params.append("status", status);
  }

  if (statuses) {
    params.append("statuses", statuses);
  }

  if (from) {
    params.append("from", from);
  }

  if (to) {
    params.append("to", to);
  }

  if (search) {
    params.append("search", search);
  }

  if (searchType) {
    params.append("search_type", searchType);
  }

  if (paymentMethod) {
    params.append("payment_method", paymentMethod);
  }

  if (pickupLocation) {
    params.append("pickup_location", pickupLocation);
  }

  if (courierName) {
    params.append("courier_name", courierName);
  }

  if (forShipments) {
    params.append("for_shipments", "true");
  }

  if (bookedTab) {
    params.append("booked_tab", bookedTab);
  }

  if (companyId && companyId !== "ALL") {
    params.append("company_id", companyId);
  }

  const res = await fetch(
    apiUrl(`/api/orders?${params.toString()}`),
    {
      method: "GET",
      ...defaultFetchOptions,
    }
  );

  const data = await res.json();

  if (!res.ok) {
    throw new Error(
      data.message || "Failed to fetch orders"
    );
  }

  return data;
};

export const getOrderByAwb = async (awbNumber) => {
  const encoded = encodeURIComponent(String(awbNumber).trim());
  const res = await fetch(
    apiUrl(`/api/orders/awb/${encoded}`),
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch AWB");
  }

  return data;
};

export const getPublicOrderByAwb = async (awbNumber) => {
  const encoded = encodeURIComponent(String(awbNumber).trim());
  const res = await fetch(
    apiUrl(`/api/public/orders/awb/${encoded}`),
    { cache: "no-store" }
  );

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch AWB");
  }

  return data;
};

export const getOrdersByUser = async (userId) => {
  try {
    const response = await fetch(
      apiUrl(`/api/users/${userId}/orders`),
      {
        method: "GET",
        credentials: "include",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to fetch orders");
    }

    return data;
  } catch (error) {
    console.error("Get orders by user error:", error);
    throw error;
  }
};

export const getOrdersByCompany = async (
  companyID,
  {
    page = 1,
    perPage = 20,
    paymentMethod,
    shippingStatus,
    from,
    to,
    search,
    searchType,
  } = {}
) => {
  try {
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
    });

    if (paymentMethod && paymentMethod !== "all") {
      params.append("payment_method", paymentMethod);
    }
    if (shippingStatus && shippingStatus !== "ALL") {
      params.append("shipping_status", shippingStatus);
    }
    if (from) params.append("from", from);
    if (to) params.append("to", to);
    if (search) params.append("search", search);
    if (searchType) params.append("search_type", searchType);

    const response = await fetch(
      apiUrl(
        `/api/companies/${encodeURIComponent(companyID)}/orders?${params.toString()}`
      ),
      {
        method: "GET",
        credentials: "include",
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Failed to fetch company orders");
    }

    return data;
  } catch (error) {
    console.error("Get orders by company error:", error);
    throw error;
  }
};

export const updateOrderWalletFields = async (payload) => {
  const response = await fetch(apiUrl(`/api/external/orders/update-wallet-fields`), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "Failed to update order shipment details");
  }
  return data;
};

export const updateOrder = async (formData) => {
  try {
    const response = await fetch(
      apiUrl(`/api/external/orders/update-order`),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify(formData),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.message || "Failed to update order"
      );
    }

    return data;
  } catch (error) {
    console.error("Update order error:", error);
    throw error;
  }
};

export const searchOrderCustomers = async ({
  q,
  companyId,
  limit = 10,
} = {}) => {
  const term = String(q || "").trim();
  if (term.length < 2) {
    return { success: true, customers: [] };
  }

  const params = new URLSearchParams({
    q: term,
    limit: String(limit),
  });
  if (companyId) {
    params.set("companyId", companyId);
  }

  const res = await fetch(
    apiUrl(`/api/external/orders/customers/search?${params.toString()}`),
    {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to search customers");
  }
  return data;
};

export const createOrder = async (payload, { documents = [] } = {}) => {
  const hasDocuments = documents.length > 0;
  let body;
  let headers = {};

  if (hasDocuments) {
    const formData = new FormData();
    formData.append("data", JSON.stringify(payload));
    formData.append(
      "document_types",
      JSON.stringify(documents.map((item) => item.documentType))
    );
    documents.forEach((item) => {
      formData.append("documents", item.file);
    });
    body = formData;
  } else {
    headers = { "Content-Type": "application/json" };
    body = JSON.stringify(payload);
  }

  const res = await fetch(apiUrl(`/api/external/orders/create-order`), {
    method: "POST",
    credentials: "include",
    headers,
    body,
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || data.message || "Failed to create order");
  }

  return data;
};

export const getOrderDocumentUrl = async (orderId, documentIndex) => {
  const res = await fetch(
    apiUrl(`/api/external/orders/${orderId}/documents/${documentIndex}/url`),
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch document URL");
  }
  return {
    url: data.url || data.document?.downloadUrl,
    document: data.document,
  };
};

export const uploadOrderDocuments = async (orderId, file, documentType) => {
  const formData = new FormData();
  formData.append("documents", file);
  formData.append("document_types", JSON.stringify([documentType]));

  const res = await fetch(apiUrl(`/api/external/orders/${orderId}/documents`), {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to upload document");
  }
  return data;
};

export const getOrderIdSequences = async () => {
  const res = await fetch(apiUrl(`/api/external/orders/order-id-sequences`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch order ID sequences");
  }
  return data;
};

export const getNextOrderId = async ({ sequence = "alphanumeric", companyId } = {}) => {
  const params = new URLSearchParams({ sequence });
  if (companyId) {
    params.set("companyId", companyId);
  }

  const res = await fetch(
    apiUrl(`/api/external/orders/next-order-id?${params.toString()}`),
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch next order ID");
  }
  return data;
};

export const cancelOrder = async (orderIds) => {
  const ids = Array.isArray(orderIds) ? orderIds : [orderIds];
  const res = await fetch(apiUrl(`/api/external/orders/cancel-order`), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ order_id: ids }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to cancel order");
  }
  return data;
};

export const cancelShipments = async (awbs) => {
  const list = Array.isArray(awbs) ? awbs : [awbs];
  const res = await fetch(apiUrl(`/api/external/shipments/cancel`), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ awbs: list }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to cancel shipment");
  }
  return data;
};