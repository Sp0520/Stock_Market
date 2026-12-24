import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

const DEFAULT_SUPPORTED_BROKERS = [
  { id: 'DHAN', name: 'DhanHQ', authFields: ['clientId', 'accessToken'], docsHint: 'web.dhan.co -> My Profile -> Access DhanHQ APIs' },
  { id: 'UPSTOX', name: 'Upstox API v2', authFields: ['apiKey', 'accessToken'], docsHint: 'account.upstox.com/developer/apps' },
  { id: 'ZERODHA', name: 'Zerodha Kite Connect', authFields: ['apiKey', 'accessToken'], docsHint: 'developers.kite.trade' },
  { id: 'ANGELONE', name: 'Angel One SmartAPI', authFields: ['clientId', 'apiKey', 'accessToken'], docsHint: 'smartapi.angelbroking.com' }
];

export const fetchSupportedBrokersApi = async () => {
  try {
    const res = await fetch(`${getApiBaseUrl()}/broker/supported`);
    const json = await handleApiResponse(res);
    if (json && Array.isArray(json.data)) return json.data;
  } catch {
    // Fallback list keeps broker UI usable when offline
  }
  return DEFAULT_SUPPORTED_BROKERS;
};

export const fetchBrokerFeedStatusApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/broker/feed/status`);
  return handleApiResponse(res);
};

export const fetchBrokerStatusApi = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) return { success: true, tradingMode: 'PAPER', connected: false, broker: null };
  try {
    const res = await fetch(`${getApiBaseUrl()}/broker/status`, { headers: getAuthHeaders() });
    return await handleApiResponse(res);
  } catch {
    return { success: true, tradingMode: 'PAPER', connected: false, broker: null };
  }
};

export const connectBrokerAccountApi = async (payload) => {
  const res = await fetch(`${getApiBaseUrl()}/broker/connect`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload)
  });
  return handleApiResponse(res);
};

export const setBrokerTradingModeApi = async (mode) => {
  const res = await fetch(`${getApiBaseUrl()}/broker/mode`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ mode })
  });
  return handleApiResponse(res);
};

export const disconnectBrokerAccountApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/broker/disconnect`, {
    method: 'POST',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};

export const fetchBrokerLiveFundsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/broker/funds`, { headers: getAuthHeaders() });
  return handleApiResponse(res);
};

export const fetchBrokerLiveHoldingsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/broker/holdings`, { headers: getAuthHeaders() });
  return handleApiResponse(res);
};

export const placeLiveBrokerOrderApi = async (payload) => {
  const res = await fetch(`${getApiBaseUrl()}/broker/order`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload)
  });
  return handleApiResponse(res);
};
