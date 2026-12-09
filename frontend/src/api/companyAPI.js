import { apiUrl, getApiBase } from "./apiBase.js";

/** Full company list with registration fields — requires Registration Overview read. */
export const getCompanies = async () => {
  const res = await fetch(apiUrl(`/api/companies`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch companies");
  }
  return data;
};

/** Minimal company list for section pages (wallet, rates, invoices, orders, etc.). */
export const getCompanySelector = async () => {
  const res = await fetch(apiUrl(`/api/companies/selector`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch companies");
  }
  return data;
};

/** Pickup/order/reverse-pickup company fields without user-management data. */
export const getCompanyOperationalContext = async (companyID) => {
  const res = await fetch(
    apiUrl(`/api/companies/${encodeURIComponent(companyID)}/operational-context`),
    {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    }
  );

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch company context");
  }
  return data;
};

export const getCompanyDetail = async (companyID) => {
  const res = await fetch(apiUrl(`/api/companies/${companyID}`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch company details");
  }
  return data;
};

export const registerCompanyUser = async (companyID, payload) => {
  const res = await fetch(apiUrl(`/api/companies/${companyID}/users`), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to register company user");
  }
  return data;
};

export const updateCompanyUser = async (companyID, userId, payload) => {
  const res = await fetch(apiUrl(`/api/companies/${companyID}/users/${userId}`), {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to update company user");
  }
  return data;
};

export const deleteCompanyUser = async (companyID, userId) => {
  const res = await fetch(apiUrl(`/api/companies/${companyID}/users/${userId}`), {
    method: "DELETE",
    credentials: "include",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to remove company user");
  }
  return data;
};

export const deleteCompany = async (companyID) => {
  const res = await fetch(apiUrl(`/api/companies/${companyID}`), {
    method: "DELETE",
    credentials: "include",
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || "Failed to delete company");
  }
  return data;
};
