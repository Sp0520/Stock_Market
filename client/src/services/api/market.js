import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

/**
 * Modular Market & Stock Discovery API client.
 */
export const fetchLiveMarketIndices = async () => {
  const res = await fetch(`${getApiBaseUrl()}/indices`, { headers: getAuthHeaders() });
  const json = await handleApiResponse(res);
  return json.data || [];
};

export const searchEquityDirectory = async (query = '') => {
  const res = await fetch(`${getApiBaseUrl()}/stocks/search?q=${encodeURIComponent(query)}`);
  const json = await handleApiResponse(res);
  return json.data || [];
};

export const fetchStockQuote = async (symbol) => {
  const res = await fetch(`${getApiBaseUrl()}/stocks/quote?symbol=${encodeURIComponent(symbol)}`);
  const json = await handleApiResponse(res);
  return json.data || null;
};

export const fetchEquityChart = async (symbol, timeframe = '1M') => {
  const res = await fetch(
    `${getApiBaseUrl()}/stocks/${encodeURIComponent(symbol)}/chart?timeframe=${encodeURIComponent(timeframe)}`
  );
  const json = await handleApiResponse(res);
  return json.data || [];
};
