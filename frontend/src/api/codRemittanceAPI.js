import { apiUrl, getApiBase } from "./apiBase.js";

const defaultFetchOptions = {
  credentials: "include",
  cache: "no-store",
};

const parseJson = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || "Request failed");
  }
  return data;
};

export const getAdminCodSummary = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/summary${qs ? `?${qs}` : ""}`),
    { ...defaultFetchOptions }
  );
  return parseJson(res);
};

export const getUserCodSummary = async () => {
  const res = await fetch(apiUrl("/api/cod-remittance/summary"), {
    ...defaultFetchOptions,
  });
  return parseJson(res);
};

export const getAdminCodSettlements = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/settlements?${qs}`),
    { ...defaultFetchOptions }
  );
  return parseJson(res);
};

export const getUserCodSettlements = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    apiUrl(`/api/cod-remittance/settlements?${qs}`),
    { ...defaultFetchOptions }
  );
  return parseJson(res);
};

export const downloadAdminCodExport = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  window.open(
    `${getApiBase()}/api/cod-remittance/admin/settlements/export?${qs}`,
    "_blank"
  );
};

export const downloadUserCodExport = (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  window.open(
    `${getApiBase()}/api/cod-remittance/settlements/export?${qs}`,
    "_blank"
  );
};

export const previewCourierSettlement = async (file) => {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(
    apiUrl("/api/cod-remittance/admin/courier-settlement/preview"),
    { method: "POST", credentials: "include", body: form }
  );
  return parseJson(res);
};

export const confirmCourierSettlement = async (batchId) => {
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/courier-settlement/${batchId}/confirm`),
    { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } }
  );
  return parseJson(res);
};

export const verifyCourierSettlementBank = async (batchId, body) => {
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/courier-settlement/${batchId}/verify-bank`),
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return parseJson(res);
};

export const previewClientRemittance = async (settlementIds) => {
  const res = await fetch(
    apiUrl("/api/cod-remittance/admin/client-remittance/preview"),
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settlementIds }),
    }
  );
  return parseJson(res);
};

export const recordClientRemittance = async (formData) => {
  const res = await fetch(
    apiUrl("/api/cod-remittance/admin/client-remittance/pay"),
    { method: "POST", credentials: "include", body: formData }
  );
  return parseJson(res);
};

export const getAdminRemittanceHistory = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/client-remittance/history?${qs}`),
    { ...defaultFetchOptions }
  );
  return parseJson(res);
};

export const getUserRemittanceHistory = async (params = {}) => {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(
    apiUrl(`/api/cod-remittance/client-remittance/history?${qs}`),
    { ...defaultFetchOptions }
  );
  return parseJson(res);
};

export const downloadRemittanceStatement = (remittanceId, format = "xlsx", admin = false) => {
  const base = admin
    ? `/api/cod-remittance/admin/statements/${remittanceId}`
    : `/api/cod-remittance/statements/${remittanceId}`;
  const qs = format === "pdf" ? "?format=pdf" : "";
  window.open(`${getApiBase()}${base}${qs}`, "_blank");
};

export const getUserBankAccount = async () => {
  const res = await fetch(apiUrl("/api/cod-remittance/bank-account"), {
    ...defaultFetchOptions,
  });
  return parseJson(res);
};

export const submitUserBankAccount = async (body) => {
  const res = await fetch(apiUrl("/api/cod-remittance/bank-account"), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseJson(res);
};

export const listAdminBankAccounts = async () => {
  const res = await fetch(apiUrl("/api/cod-remittance/admin/bank-accounts"), {
    ...defaultFetchOptions,
  });
  return parseJson(res);
};

export const verifyAdminBankAccount = async (companyID, body) => {
  const res = await fetch(
    apiUrl(`/api/cod-remittance/admin/bank-accounts/${companyID}/verify`),
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  return parseJson(res);
};