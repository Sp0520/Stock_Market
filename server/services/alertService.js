const crypto = require('crypto');
const { marketEvents } = require('./marketEngine');
const { logAuditEvent } = require('./auditService');
const { notifyPriceAlertFired } = require('./notificationService');
const {
  upsertPriceAlertDb,
  deletePriceAlertDb,
  listPriceAlertsFromDb
} = require('./alertsWatchlistsRepo');

const ALERT_STORE = new Map(); // alertId -> alert
const CONDITIONS = new Set(['ABOVE', 'BELOW']);

const normalizeSymbol = (sym) =>
  String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();

function createPriceAlert({ userId, symbol, condition, targetPrice, note = '' }) {
  const cleanSym = normalizeSymbol(symbol);
  const cleanCond = String(condition || 'ABOVE').toUpperCase().trim();
  const numPrice = Number(targetPrice);

  if (!cleanSym) throw new Error('Stock symbol is required.');
  if (!CONDITIONS.has(cleanCond)) throw new Error('Condition must be ABOVE or BELOW.');
  if (!Number.isFinite(numPrice) || numPrice <= 0) {
    throw new Error('Target price must be a positive number.');
  }

  const id = `ALR_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const alert = {
    id,
    userId,
    symbol: cleanSym,
    condition: cleanCond,
    targetPrice: Number(numPrice.toFixed(2)),
    note: String(note || '').slice(0, 140),
    triggered: false,
    createdAt: new Date().toISOString(),
    triggeredAt: null,
    triggeredPrice: null
  };

  ALERT_STORE.set(id, alert);
  upsertPriceAlertDb(alert).catch(() => {});
  return alert;
}

async function hydrateAlertsFromDb() {
  const rows = await listPriceAlertsFromDb(null);
  for (const row of rows) {
    if (row?.id && !ALERT_STORE.has(row.id)) {
      ALERT_STORE.set(row.id, row);
    }
  }
  return rows.length;
}

function listPriceAlerts(userId) {
  const results = [];
  for (const alert of ALERT_STORE.values()) {
    if (String(alert.userId) === String(userId)) {
      results.push(alert);
    }
  }
  return results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function deletePriceAlert(userId, alertId) {
  const alert = ALERT_STORE.get(alertId);
  if (!alert || String(alert.userId) !== String(userId)) return null;
  ALERT_STORE.delete(alertId);
  deletePriceAlertDb(userId, alertId).catch(() => {});
  return alert;
}

function resetPriceAlert(userId, alertId) {
  const alert = ALERT_STORE.get(alertId);
  if (!alert || String(alert.userId) !== String(userId)) return null;
  alert.triggered = false;
  alert.triggeredAt = null;
  alert.triggeredPrice = null;
  upsertPriceAlertDb(alert).catch(() => {});
  return alert;
}

function evaluatePriceAlertsForQuotes(quotesMap) {
  if (!quotesMap || ALERT_STORE.size === 0) return [];
  const fired = [];

  for (const alert of ALERT_STORE.values()) {
    if (alert.triggered) continue;
    const quote = quotesMap.get
      ? quotesMap.get(alert.symbol)
      : quotesMap[alert.symbol];
    const price = Number(quote?.price ?? quote);
    if (!Number.isFinite(price) || price <= 0) continue;

    const hit =
      (alert.condition === 'ABOVE' && price >= alert.targetPrice) ||
      (alert.condition === 'BELOW' && price <= alert.targetPrice);

    if (!hit) continue;

    alert.triggered = true;
    alert.triggeredAt = new Date().toISOString();
    alert.triggeredPrice = Number(price.toFixed(2));
    fired.push(alert);

    logAuditEvent({
      userId: alert.userId,
      action: 'PRICE_ALERT_TRIGGERED',
      entityType: 'PRICE_ALERT',
      entityId: alert.id,
      metadata: {
        symbol: alert.symbol,
        condition: alert.condition,
        targetPrice: alert.targetPrice,
        triggeredPrice: alert.triggeredPrice
      }
    }).catch(() => {});

    marketEvents.emit('price_alert', alert);
    upsertPriceAlertDb(alert).catch(() => {});
    notifyPriceAlertFired(alert).catch(() => {});
  }

  return fired;
}

marketEvents.on('tick', (payload) => {
  if (!payload || !Array.isArray(payload.stocks) || ALERT_STORE.size === 0) return;
  const quotesMap = new Map();
  for (const s of payload.stocks) {
    if (s && s.symbol && typeof s.price === 'number') {
      quotesMap.set(normalizeSymbol(s.symbol), s.price);
    }
  }
  evaluatePriceAlertsForQuotes(quotesMap);
});

module.exports = {
  createPriceAlert,
  listPriceAlerts,
  deletePriceAlert,
  resetPriceAlert,
  evaluatePriceAlertsForQuotes,
  hydrateAlertsFromDb
};
