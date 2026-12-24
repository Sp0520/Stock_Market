import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const fetchPriceAlertsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/alerts`, {
    headers: getAuthHeaders()
  });
  const json = await handleApiResponse(res);
  return json.data || [];
};

export const createPriceAlertApi = async ({ symbol, condition, targetPrice, note = '' }) => {
  const res = await fetch(`${getApiBaseUrl()}/alerts`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ symbol, condition, targetPrice, note })
  });
  const json = await handleApiResponse(res);
  return json.data;
};

export const deletePriceAlertApi = async (id) => {
  const res = await fetch(`${getApiBaseUrl()}/alerts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};

export const resetPriceAlertApi = async (id) => {
  const res = await fetch(`${getApiBaseUrl()}/alerts/${encodeURIComponent(id)}/reset`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  const json = await handleApiResponse(res);
  return json.data;
};
