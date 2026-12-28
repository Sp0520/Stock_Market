import { apiFetch, getAuthHeaders } from './core.js';

export async function fetchTradeJournal() {
  const data = await apiFetch('/journal', { headers: getAuthHeaders() });
  return data?.data || {};
}

export async function fetchTradeJournalAnalytics() {
  const data = await apiFetch('/journal/analytics', { headers: getAuthHeaders() });
  return data?.data || { totalEntries: 0, notesCount: 0, uniqueTags: 0, topTag: null, byTag: [] };
}

export async function saveTradeJournalEntry(orderId, { tag = '', note = '' }) {
  const data = await apiFetch(`/journal/${encodeURIComponent(orderId)}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ tag, note })
  });
  return data;
}
