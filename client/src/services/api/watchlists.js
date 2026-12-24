import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from './core.js';

export const fetchWatchlistGroupsApi = async () => {
  const res = await fetch(`${getApiBaseUrl()}/watchlists`, {
    headers: getAuthHeaders()
  });
  const json = await handleApiResponse(res);
  return json.data || [];
};

export const createWatchlistGroupApi = async (name, symbols = []) => {
  const res = await fetch(`${getApiBaseUrl()}/watchlists`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ name, symbols })
  });
  const json = await handleApiResponse(res);
  return json.data;
};

export const updateWatchlistGroupApi = async (id, payload) => {
  const res = await fetch(`${getApiBaseUrl()}/watchlists/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload)
  });
  const json = await handleApiResponse(res);
  return json.data;
};

export const deleteWatchlistGroupApi = async (id) => {
  const res = await fetch(`${getApiBaseUrl()}/watchlists/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders()
  });
  return handleApiResponse(res);
};
