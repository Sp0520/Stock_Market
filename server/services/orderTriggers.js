const crypto = require('crypto');
const { marketEvents } = require('./marketEngine');
const { logAuditEvent } = require('./auditService');
const { upsertTriggerOrderDb, listActiveTriggersDb } = require('./dataRepo');
const { notifyTriggerOrderFired } = require('./notificationService');

const TRIGGER_TYPES = new Set(['STOP_LOSS', 'TARGET', 'GTT', 'TRAILING_SL']);
const SIDES = new Set(['BUY', 'SELL']);
const TRIGGER_STORE = new Map(); // orderId -> order
let triggerExecutor = null;

const normalizeSymbol = (sym) => String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();

function registerTriggerExecutor(fn) {
  triggerExecutor = typeof fn === 'function' ? fn : null;
}

function createTriggerOrder({
  userId,
  symbol,
  side,
  triggerType,
  triggerPrice,
  limitPrice = null,
  trailPercent = null,
  ocoGroupId = null,
  autoExecute = true,
  qty
}) {
  const cleanSym = normalizeSymbol(symbol);
  const cleanSide = String(side || '').toUpperCase().trim();
  const cleanType = String(triggerType || 'GTT').toUpperCase().trim();
  const numTrigger = Number(triggerPrice);
  const numQty = Number(qty);
  const numLimit = limitPrice !== null && limitPrice !== undefined && limitPrice !== '' ? Number(limitPrice) : null;
  const numTrail = trailPercent !== null && trailPercent !== undefined && trailPercent !== '' ? Number(trailPercent) : null;

  if (!cleanSym) throw new Error('Stock symbol is required.');
  if (!SIDES.has(cleanSide)) throw new Error('Order side must be BUY or SELL.');
  if (!TRIGGER_TYPES.has(cleanType)) throw new Error('Trigger type must be STOP_LOSS, TARGET, GTT, or TRAILING_SL.');
  if (!Number.isFinite(numTrigger) || numTrigger <= 0) throw new Error('Trigger price must be a positive number.');
  if (!Number.isInteger(numQty) || numQty <= 0) throw new Error('Quantity must be a positive whole number.');
  if (numLimit !== null && (!Number.isFinite(numLimit) || numLimit <= 0)) {
    throw new Error('Limit price must be a positive number.');
  }
  if (cleanType === 'TRAILING_SL' && (!Number.isFinite(numTrail) || numTrail <= 0 || numTrail > 50)) {
    throw new Error('Trailing percentage must be between 0.01% and 50%.');
  }

  // Default condition:
  // - STOP_LOSS / TRAILING_SL SELL triggers when price <= trigger; BUY when price >= trigger
  // - TARGET SELL triggers when price >= trigger; BUY when price <= trigger
  // - GTT BUY triggers when price <= trigger; SELL when price >= trigger
  const condition =
    cleanType === 'STOP_LOSS' || cleanType === 'TRAILING_SL'
      ? cleanSide === 'SELL' ? 'LTE' : 'GTE'
      : cleanType === 'TARGET'
        ? cleanSide === 'SELL' ? 'GTE' : 'LTE'
        : cleanSide === 'BUY' ? 'LTE' : 'GTE';

  const id = `TRG_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const order = {
    id,
    userId,
    symbol: cleanSym,
    side: cleanSide,
    triggerType: cleanType,
    condition,
    triggerPrice: Number(numTrigger.toFixed(2)),
    limitPrice: numLimit !== null ? Number(numLimit.toFixed(2)) : null,
    trailPercent: cleanType === 'TRAILING_SL' ? Number(numTrail.toFixed(3)) : null,
    ocoGroupId: ocoGroupId ? String(ocoGroupId) : null,
    watermarkPrice: null,
    qty: numQty,
    status: 'ACTIVE',
    autoExecute: Boolean(autoExecute),
    executionStatus: null,
    executionOrderId: null,
    executionMessage: null,
    createdAt: new Date().toISOString(),
    triggeredAt: null,
    triggeredPrice: null
  };

  TRIGGER_STORE.set(id, order);
  upsertTriggerOrderDb(order).catch(() => {});
  return order;
}

/**
 * Create a linked One-Cancels-Other (OCO) Bracket pair: Target + Stop-Loss.
 * When either leg triggers, the sibling leg is automatically cancelled.
 */
function createBracketOrder({
  userId,
  symbol,
  side = 'SELL',
  qty,
  targetPrice,
  stopLossPrice,
  autoExecute = true
}) {
  const numTarget = Number(targetPrice);
  const numSl = Number(stopLossPrice);
  if (!Number.isFinite(numTarget) || numTarget <= 0 || !Number.isFinite(numSl) || numSl <= 0) {
    throw new Error('Both targetPrice and stopLossPrice must be positive numbers.');
  }
  const cleanSide = String(side || 'SELL').toUpperCase().trim();
  if (cleanSide === 'SELL' && numTarget <= numSl) {
    throw new Error('For a SELL bracket, targetPrice must be greater than stopLossPrice.');
  }
  if (cleanSide === 'BUY' && numTarget >= numSl) {
    throw new Error('For a BUY bracket, targetPrice must be less than stopLossPrice.');
  }

  const ocoGroupId = `OCO_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const targetOrder = createTriggerOrder({
    userId,
    symbol,
    side: cleanSide,
    triggerType: 'TARGET',
    triggerPrice: numTarget,
    ocoGroupId,
    autoExecute,
    qty
  });
  const stopLossOrder = createTriggerOrder({
    userId,
    symbol,
    side: cleanSide,
    triggerType: 'STOP_LOSS',
    triggerPrice: numSl,
    ocoGroupId,
    autoExecute,
    qty
  });

  return { ocoGroupId, targetOrder, stopLossOrder };
}

function listTriggerOrders(userId) {
  const results = [];
  for (const order of TRIGGER_STORE.values()) {
    if (String(order.userId) === String(userId)) {
      results.push(order);
    }
  }
  results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return results;
}

function cancelTriggerOrder(userId, orderId) {
  const order = TRIGGER_STORE.get(orderId);
  if (!order || String(order.userId) !== String(userId)) {
    return null;
  }
  if (order.status !== 'ACTIVE') {
    throw new Error(`Order cannot be cancelled (current status: ${order.status}).`);
  }
  order.status = 'CANCELLED';
  order.cancelledAt = new Date().toISOString();
  upsertTriggerOrderDb(order).catch(() => {});
  return order;
}

async function hydrateTriggersFromDb() {
  const rows = await listActiveTriggersDb();
  for (const order of rows) {
    if (order?.id && !TRIGGER_STORE.has(order.id)) {
      TRIGGER_STORE.set(order.id, order);
    }
  }
  return rows.length;
}

function emitTriggerUpdate(order) {
  marketEvents.emit('trigger', order);
  notifyTriggerOrderFired(order).catch(() => {});
  upsertTriggerOrderDb(order).catch(() => {});
  logAuditEvent({
    userId: order.userId,
    action: 'TRIGGER_EXECUTED',
    entityType: 'TRIGGER_ORDER',
    entityId: order.id,
    metadata: {
      symbol: order.symbol,
      side: order.side,
      triggerType: order.triggerType,
      triggerPrice: order.triggerPrice,
      executedPrice: order.triggeredPrice,
      qty: order.qty,
      executionStatus: order.executionStatus,
      executionOrderId: order.executionOrderId
    }
  }).catch(() => {});
}

function evaluateTriggersAgainstPrices(stocks = []) {
  if (!TRIGGER_STORE.size || !Array.isArray(stocks) || !stocks.length) return [];

  const priceMap = new Map();
  for (const s of stocks) {
    if (s?.symbol && Number.isFinite(Number(s.price))) {
      priceMap.set(normalizeSymbol(s.symbol), Number(s.price));
    }
  }

  const triggered = [];
  for (const order of TRIGGER_STORE.values()) {
    if (order.status !== 'ACTIVE') continue;
    const ltp = priceMap.get(order.symbol);
    if (ltp === undefined) continue;

    // Ratchet trailing stop-loss watermark & dynamic trigger price on favorable moves
    if (order.triggerType === 'TRAILING_SL' && Number.isFinite(order.trailPercent)) {
      const trailFraction = order.trailPercent / 100;
      if (order.side === 'SELL') {
        if (order.watermarkPrice === null || ltp > order.watermarkPrice) {
          order.watermarkPrice = Number(ltp.toFixed(2));
          const candidate = Number((ltp * (1 - trailFraction)).toFixed(2));
          if (candidate > order.triggerPrice) {
            order.triggerPrice = candidate;
            upsertTriggerOrderDb(order).catch(() => {});
          }
        }
      } else if (order.watermarkPrice === null || ltp < order.watermarkPrice) {
        order.watermarkPrice = Number(ltp.toFixed(2));
        const candidate = Number((ltp * (1 + trailFraction)).toFixed(2));
        if (candidate < order.triggerPrice) {
          order.triggerPrice = candidate;
          upsertTriggerOrderDb(order).catch(() => {});
        }
      }
    }

    const hit =
      (order.condition === 'GTE' && ltp >= order.triggerPrice) ||
      (order.condition === 'LTE' && ltp <= order.triggerPrice);

    if (hit) {
      order.status = 'TRIGGERED';
      order.triggeredAt = new Date().toISOString();
      order.triggeredPrice = Number(ltp.toFixed(2));
      order.executionStatus = order.autoExecute && triggerExecutor ? 'PENDING_EXECUTION' : 'NOTIFICATION_ONLY';
      triggered.push(order);

      // Cancel any active OCO sibling leg in the same bracket group
      if (order.ocoGroupId) {
        for (const sibling of TRIGGER_STORE.values()) {
          if (
            sibling.id !== order.id &&
            sibling.ocoGroupId === order.ocoGroupId &&
            sibling.status === 'ACTIVE'
          ) {
            sibling.status = 'CANCELLED';
            sibling.cancelledAt = order.triggeredAt;
            sibling.cancelReason = 'OCO_SIBLING_TRIGGERED';
            upsertTriggerOrderDb(sibling).catch(() => {});
          }
        }
      }

      if (order.autoExecute && triggerExecutor) {
        Promise.resolve()
          .then(() => triggerExecutor(order))
          .then((execRes) => {
            if (execRes?.executed) {
              order.executionStatus = 'EXECUTED';
              order.executionOrderId = execRes.orderId || null;
              order.executionMessage = execRes.message || 'Auto-executed on trigger.';
            } else {
              order.executionStatus = 'FAILED';
              order.executionMessage = execRes?.message || 'Auto-execution skipped.';
            }
          })
          .catch((err) => {
            order.executionStatus = 'FAILED';
            order.executionMessage = err?.message || 'Auto-execution failed.';
          })
          .finally(() => emitTriggerUpdate(order));
      } else {
        emitTriggerUpdate(order);
      }
    }
  }
  return triggered;
}

function resetTriggerStoreForTests() {
  TRIGGER_STORE.clear();
  triggerExecutor = null;
}

// Subscribe to live market ticks automatically
marketEvents.on('tick', (payload) => {
  if (payload?.stocks) {
    evaluateTriggersAgainstPrices(payload.stocks);
  }
});

module.exports = {
  createTriggerOrder,
  createBracketOrder,
  listTriggerOrders,
  cancelTriggerOrder,
  evaluateTriggersAgainstPrices,
  hydrateTriggersFromDb,
  registerTriggerExecutor,
  resetTriggerStoreForTests
};
