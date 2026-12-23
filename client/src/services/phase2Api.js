import { getApiBaseUrl } from './api.js';

const getHeaders = () => {
  const token = localStorage.getItem('authToken');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

const handleJson = async (res) => {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(json.message || `Request failed (${res.status})`);
  }
  return json;
};

const GUEST_TRIGGERS_KEY = 'finnexa_guest_triggers';

const readGuestTriggers = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_TRIGGERS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

const writeGuestTriggers = (list) => {
  try {
    localStorage.setItem(GUEST_TRIGGERS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
};

export const fetchTriggerOrders = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) return readGuestTriggers();
  const res = await fetch(`${getApiBaseUrl()}/orders/triggers`, { headers: getHeaders() });
  const json = await handleJson(res);
  return json.data || [];
};

export const createTriggerOrderApi = async (payload) => {
  const token = localStorage.getItem('authToken');
  if (!token) {
    const side = String(payload.side || 'BUY').toUpperCase();
    const triggerType = String(payload.triggerType || 'GTT').toUpperCase();
    const condition =
      triggerType === 'STOP_LOSS'
        ? side === 'SELL' ? 'LTE' : 'GTE'
        : triggerType === 'TARGET'
          ? side === 'SELL' ? 'GTE' : 'LTE'
          : side === 'BUY' ? 'LTE' : 'GTE';

    const order = {
      id: `TRG_SBX_${Date.now().toString(36).toUpperCase()}`,
      symbol: String(payload.symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim(),
      side,
      triggerType,
      condition,
      triggerPrice: Number(payload.triggerPrice),
      limitPrice: payload.limitPrice ? Number(payload.limitPrice) : null,
      qty: Number(payload.qty),
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };
    const next = [order, ...readGuestTriggers()];
    writeGuestTriggers(next);
    return {
      success: true,
      message: `Sandbox ${triggerType} ${side} trigger created for ${order.qty} ${order.symbol} @ ₹${order.triggerPrice}.`,
      data: order
    };
  }
  const res = await fetch(`${getApiBaseUrl()}/orders/triggers`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  return handleJson(res);
};

export const cancelTriggerOrderApi = async (orderId) => {
  const token = localStorage.getItem('authToken');
  if (!token) {
    const next = readGuestTriggers().map((o) =>
      o.id === orderId ? { ...o, status: 'CANCELLED', cancelledAt: new Date().toISOString() } : o
    );
    writeGuestTriggers(next);
    return { success: true, message: 'Sandbox trigger cancelled.' };
  }
  const res = await fetch(`${getApiBaseUrl()}/orders/triggers/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return handleJson(res);
};

export const fetchTaxReport = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) {
    throw new Error('Sign in to view your estimated STCG/LTCG capital gains tax report.');
  }
  const res = await fetch(`${getApiBaseUrl()}/portfolio/tax-report`, { headers: getHeaders() });
  return handleJson(res);
};

export const fetchPortfolioPerformance = async (days = 30) => {
  const token = localStorage.getItem('authToken');
  if (!token) {
    throw new Error('Sign in to view your equity curve & benchmark analytics.');
  }
  const res = await fetch(`${getApiBaseUrl()}/portfolio/performance?days=${encodeURIComponent(days)}`, {
    headers: getHeaders()
  });
  return handleJson(res);
};

export const fetchAdminAuditLogs = async ({ limit = 100, action = '' } = {}) => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (action && action !== 'ALL') params.set('action', action);
  const res = await fetch(`${getApiBaseUrl()}/admin/audit-logs?${params.toString()}`, {
    headers: getHeaders()
  });
  return handleJson(res);
};
