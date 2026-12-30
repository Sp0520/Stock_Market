import { getApiBaseUrl, getAuthHeaders as getHeaders, handleApiResponse as handleJson } from './api/core.js';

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
      triggerType === 'STOP_LOSS' || triggerType === 'TRAILING_SL'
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
      trailPercent: triggerType === 'TRAILING_SL' ? Number(payload.trailPercent) || 2 : null,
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

export const createBracketOrderApi = async ({ symbol, side = 'SELL', qty = 1, targetPrice, stopLossPrice, autoExecute = true }) => {
  const token = localStorage.getItem('authToken');
  const cleanSymbol = String(symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
  const cleanQty = Math.max(1, Math.floor(Number(qty) || 1));
  const tgt = Number(targetPrice);
  const sl = Number(stopLossPrice);
  if (!token) {
    const ocoGroupId = `OCO_SBX_${Date.now().toString(36).toUpperCase()}`;
    const targetLeg = {
      id: `TRG_TGT_${Date.now().toString(36).toUpperCase()}`,
      ocoGroupId,
      symbol: cleanSymbol,
      side,
      triggerType: 'TARGET',
      condition: side === 'SELL' ? 'GTE' : 'LTE',
      triggerPrice: tgt,
      qty: cleanQty,
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };
    const slLeg = {
      id: `TRG_SL_${(Date.now() + 1).toString(36).toUpperCase()}`,
      ocoGroupId,
      symbol: cleanSymbol,
      side,
      triggerType: 'STOP_LOSS',
      condition: side === 'SELL' ? 'LTE' : 'GTE',
      triggerPrice: sl,
      qty: cleanQty,
      status: 'ACTIVE',
      createdAt: new Date().toISOString()
    };
    writeGuestTriggers([targetLeg, slLeg, ...readGuestTriggers()]);
    return {
      success: true,
      message: `Sandbox OCO Bracket created for ${cleanQty} ${cleanSymbol} (SL ₹${sl}, Target ₹${tgt}).`,
      data: [targetLeg, slLeg]
    };
  }
  const res = await fetch(`${getApiBaseUrl()}/orders/triggers/bracket`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({
      symbol: cleanSymbol,
      side,
      qty: cleanQty,
      targetPrice: tgt,
      stopLossPrice: sl,
      autoExecute
    })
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
