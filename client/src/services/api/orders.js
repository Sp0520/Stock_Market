import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const estimateOrderChargesApi = async (type, qty, price) => {
  const res = await fetch(`${getApiBaseUrl()}/orders/estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, qty, price })
  });
  const json = await handleApiResponse(res);
  return json.charges;
};

export const placeOrderApi = async ({ symbol, type, orderCategory = 'MARKET', qty, price }) => {
  const res = await fetch(`${getApiBaseUrl()}/orders/place`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ symbol, type, orderCategory, qty: Number(qty), price: Number(price) })
  });
  return handleApiResponse(res);
};

export const fetchTransactionsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/transactions`, { headers: getAuthHeaders() });
  return handleApiResponse(res);
};

export const fetchTradeJournalApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/journal`, { headers: getAuthHeaders() });
  const json = await handleApiResponse(res);
  return json.data || {};
};

export const saveTradeJournalApi = async (orderId, { tag = '', note = '' }) => {
  const res = await fetch(`${getApiBaseUrl()}/journal/${encodeURIComponent(orderId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ tag, note })
  });
  return handleApiResponse(res);
};
