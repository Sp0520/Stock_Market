const crypto = require('crypto');
const { marketEvents } = require('./marketEngine');
const { logAuditEvent } = require('./auditService');

const TRIGGER_TYPES = new Set(['STOP_LOSS', 'TARGET', 'GTT']);
const SIDES = new Set(['BUY', 'SELL']);
const TRIGGER_STORE = new Map(); // orderId -> order

const normalizeSymbol = (sym) => String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();

function createTriggerOrder({ userId, symbol, side, triggerType, triggerPrice, limitPrice = null, qty }) {
  const cleanSym = normalizeSymbol(symbol);
  const cleanSide = String(side || '').toUpperCase().trim();
  const cleanType = String(triggerType || 'GTT').toUpperCase().trim();
  const numTrigger = Number(triggerPrice);
  const numQty = Number(qty);
  const numLimit = limitPrice !== null && limitPrice !== undefined && limitPrice !== '' ? Number(limitPrice) : null;

  if (!cleanSym) throw new Error('Stock symbol is required.');
  if (!SIDES.has(cleanSide)) throw new Error('Order side must be BUY or SELL.');
  if (!TRIGGER_TYPES.has(cleanType)) throw new Error('Trigger type must be STOP_LOSS, TARGET, or GTT.');
  if (!Number.isFinite(numTrigger) || numTrigger <= 0) throw new Error('Trigger price must be a positive number.');
  if (!Number.isInteger(numQty) || numQty <= 0) throw new Error('Quantity must be a positive whole number.');
  if (numLimit !== null && (!Number.isFinite(numLimit) || numLimit <= 0)) {
    throw new Error('Limit price must be a positive number.');
  }

  // Default condition: STOP_LOSS SELL triggers when price <= trigger; TARGET SELL / GTT BUY checks direction
  const condition =
    cleanType === 'STOP_LOSS'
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
    qty: numQty,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
    triggeredAt: null,
    triggeredPrice: null
  };

  TRIGGER_STORE.set(id, order);
  return order;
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
  return order;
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

    const hit =
      (order.condition === 'GTE' && ltp >= order.triggerPrice) ||
      (order.condition === 'LTE' && ltp <= order.triggerPrice);

    if (hit) {
      order.status = 'TRIGGERED';
      order.triggeredAt = new Date().toISOString();
      order.triggeredPrice = Number(ltp.toFixed(2));
      triggered.push(order);
      marketEvents.emit('trigger', order);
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
          qty: order.qty
        }
      }).catch(() => {});
    }
  }
  return triggered;
}

function resetTriggerStoreForTests() {
  TRIGGER_STORE.clear();
}

// Subscribe to live market ticks automatically
marketEvents.on('tick', (payload) => {
  if (payload?.stocks) {
    evaluateTriggersAgainstPrices(payload.stocks);
  }
});

module.exports = {
  createTriggerOrder,
  listTriggerOrders,
  cancelTriggerOrder,
  evaluateTriggersAgainstPrices,
  resetTriggerStoreForTests
};
