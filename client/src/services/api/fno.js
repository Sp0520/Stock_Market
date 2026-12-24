import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const fetchFnoUnderlyingsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/fno/underlyings`);
  const json = await handleApiResponse(res);
  return json.data || [];
};

export const fetchFnoChainApi = async (symbol, expiry = '') => {
  const qs = new URLSearchParams({ symbol, ...(expiry ? { expiry } : {}) });
  const res = await fetch(`${getApiBaseUrl()}/fno/chain?${qs.toString()}`);
  const json = await handleApiResponse(res);
  return json.data;
};

export const fetchFnoPositionsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/fno/positions`, { headers: getAuthHeaders() });
  return handleApiResponse(res);
};

export const placeFnoOrderApi = async (payload) => {
  const res = await fetch(`${getApiBaseUrl()}/fno/order`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload)
  });
  return handleApiResponse(res);
};
