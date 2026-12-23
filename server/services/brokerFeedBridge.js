const { marketEvents } = require('./marketEngine');
const { getIndianMarketStatus } = require('../utils/marketHours');

const SUPPORTED_FEED_BROKERS = new Set(['DHAN', 'UPSTOX', 'ZERODHA']);

const feedState = {
  active: false,
  brokerId: null,
  connectedAt: null,
  lastTickAt: null,
  ticksIngested: 0,
  mode: 'SIMULATED_FALLBACK'
};

/**
 * Normalizes raw broker tick payloads (DhanHQ / Upstox / Zerodha Kite)
 * into the unified FinNexa SSE tick schema.
 */
function normalizeTickPayload(brokerId, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const upper = String(brokerId || '').toUpperCase().trim();

  if (upper === 'DHAN') {
    const symbol = String(raw.tradingSymbol || raw.symbol || '').toUpperCase().trim();
    const price = Number(raw.LTP ?? raw.last_price ?? raw.ltp);
    if (!symbol || !Number.isFinite(price) || price <= 0) return null;
    const prevClose = Number(raw.close ?? raw.prevClose ?? price);
    const change = Number((price - prevClose).toFixed(2));
    const changePercent = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
    return { symbol, price: Number(price.toFixed(2)), change, changePercent };
  }

  if (upper === 'UPSTOX') {
    const symbol = String(raw.symbol || raw.instrument_key || '').split('|').pop().toUpperCase().trim();
    const price = Number(raw.ltpc?.ltp ?? raw.ltp ?? raw.last_price);
    if (!symbol || !Number.isFinite(price) || price <= 0) return null;
    const prevClose = Number(raw.ltpc?.cp ?? raw.prevClose ?? price);
    const change = Number((price - prevClose).toFixed(2));
    const changePercent = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
    return { symbol, price: Number(price.toFixed(2)), change, changePercent };
  }

  if (upper === 'ZERODHA') {
    const symbol = String(raw.tradingsymbol || raw.symbol || '').toUpperCase().trim();
    const price = Number(raw.last_price ?? raw.ltp);
    if (!symbol || !Number.isFinite(price) || price <= 0) return null;
    const prevClose = Number(raw.ohlc?.close ?? raw.prevClose ?? price);
    const change = Number((price - prevClose).toFixed(2));
    const changePercent = prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0;
    return { symbol, price: Number(price.toFixed(2)), change, changePercent };
  }

  return null;
}

function ingestBrokerTicks(brokerId, rawTicks = []) {
  const normalized = (Array.isArray(rawTicks) ? rawTicks : [rawTicks])
    .map((t) => normalizeTickPayload(brokerId, t))
    .filter(Boolean);

  if (!normalized.length) return 0;

  feedState.ticksIngested += normalized.length;
  feedState.lastTickAt = new Date().toISOString();
  feedState.mode = 'BROKER_LIVE';

  marketEvents.emit('tick', {
    timestamp: feedState.lastTickAt,
    dataMode: 'BROKER_LIVE',
    marketStatus: getIndianMarketStatus(),
    stocks: normalized
  });

  return normalized.length;
}

function getBrokerFeedStatus() {
  return {
    ...feedState,
    supportedBrokers: Array.from(SUPPORTED_FEED_BROKERS)
  };
}

function disconnectBrokerFeed() {
  feedState.active = false;
  feedState.brokerId = null;
  feedState.mode = 'SIMULATED_FALLBACK';
  return getBrokerFeedStatus();
}

module.exports = {
  normalizeTickPayload,
  ingestBrokerTicks,
  getBrokerFeedStatus,
  disconnectBrokerFeed,
  SUPPORTED_FEED_BROKERS
};
