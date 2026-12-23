const { EventEmitter } = require('events');
const { STOCKS_DATABASE, MARKET_INDICES, USER_PORTFOLIO } = require('../data/stocksData');
const { getIndianMarketStatus } = require('../utils/marketHours');

const marketEvents = new EventEmitter();
marketEvents.setMaxListeners(100);

// Generate historical candlestick chart data for a stock
function generateCandleData(symbol, timeframe = '1D') {
  const stock = STOCKS_DATABASE.find((s) => s.symbol === symbol) || STOCKS_DATABASE[0];
  const basePrice = stock.price;

  let points = 50;
  let intervalMinutes = 5;
  if (timeframe === '5D') { points = 60; intervalMinutes = 30; }
  else if (timeframe === '1M') { points = 30; intervalMinutes = 1440; }
  else if (timeframe === '3M') { points = 60; intervalMinutes = 1440; }
  else if (timeframe === '6M') { points = 90; intervalMinutes = 1440; }
  else if (timeframe === '1Y') { points = 120; intervalMinutes = 2880; }
  else if (timeframe === '5Y' || timeframe === 'MAX') { points = 180; intervalMinutes = 10080; }

  const candles = [];
  let currentPrice = basePrice * 0.94;
  const now = Date.now();

  for (let i = points; i >= 0; i--) {
    const timestamp = new Date(now - i * intervalMinutes * 60 * 1000).toISOString();
    const volatility = basePrice * 0.012;
    const open = currentPrice;
    const change = (Math.random() - 0.48) * volatility;
    const close = Math.max(1, open + change);
    const high = Math.max(open, close) + Math.random() * (volatility * 0.6);
    const low = Math.min(open, close) - Math.random() * (volatility * 0.6);
    const volume = Math.floor(10000 + Math.random() * 50000);

    candles.push({
      time: timestamp,
      open: parseFloat(open.toFixed(2)),
      high: parseFloat(high.toFixed(2)),
      low: parseFloat(low.toFixed(2)),
      close: parseFloat(close.toFixed(2)),
      volume
    });

    currentPrice = close;
  }

  if (candles.length > 0) {
    candles[candles.length - 1].close = basePrice;
  }

  return candles;
}

// Calculate Indian Statutory Charges for trading (NSE/BSE)
function calculateTradeCharges(type, qty, price) {
  const normalizedType = String(type || 'BUY').toUpperCase();
  const turnover = qty * price;
  const brokerage = Math.min(20, parseFloat((turnover * 0.0003).toFixed(2))); // ₹20 flat or 0.03%
  const stt = parseFloat((turnover * 0.001).toFixed(2)); // STT 0.1%
  const exchangeTurnover = parseFloat((turnover * 0.0000325).toFixed(2));
  const gst = parseFloat(((brokerage + exchangeTurnover) * 0.18).toFixed(2));
  const sebiCharges = parseFloat((turnover * 0.000001).toFixed(2));
  const stampDuty = normalizedType === 'BUY' ? parseFloat((turnover * 0.00015).toFixed(2)) : 0;

  const totalCharges = parseFloat(
    (brokerage + stt + exchangeTurnover + gst + sebiCharges + stampDuty).toFixed(2)
  );

  return {
    turnover: parseFloat(turnover.toFixed(2)),
    brokerage,
    stt,
    exchangeTurnover,
    gst,
    sebiCharges,
    stampDuty,
    totalCharges,
    estimatedTotalAmount:
      normalizedType === 'BUY'
        ? parseFloat((turnover + totalCharges).toFixed(2))
        : parseFloat((turnover - totalCharges).toFixed(2))
  };
}

// Tick simulator to update prices smoothly and broadcast SSE updates
function tickPrices() {
  const marketStatus = getIndianMarketStatus();
  // Still tick gently outside market hours so demo terminal feels alive, labeled clearly as SIMULATED
  const volatilityFactor = marketStatus.isOpen ? 0.003 : 0.0008;

  STOCKS_DATABASE.forEach((stock) => {
    const delta = (Math.random() - 0.49) * (stock.price * volatilityFactor);
    stock.price = Math.max(0.5, parseFloat((stock.price + delta).toFixed(2)));
    stock.change = parseFloat((stock.price - stock.prevClose).toFixed(2));
    stock.changePercent = parseFloat(((stock.change / stock.prevClose) * 100).toFixed(2));
  });

  MARKET_INDICES.forEach((index) => {
    const delta = (Math.random() - 0.48) * (index.price * (volatilityFactor * 0.5));
    index.price = parseFloat((index.price + delta).toFixed(2));
    index.change = parseFloat((index.change * 0.995 + delta).toFixed(2));
    index.changePercent = parseFloat(((index.change / index.price) * 100).toFixed(2));
    index.status = index.change >= 0 ? 'positive' : 'negative';
  });

  marketEvents.emit('tick', {
    timestamp: new Date().toISOString(),
    dataMode: marketStatus.isOpen ? 'SIMULATED_LIVE_HOURS' : 'SIMULATED_AFTER_HOURS',
    marketStatus,
    indices: MARKET_INDICES,
    stocks: STOCKS_DATABASE.slice(0, 20).map((s) => ({
      symbol: s.symbol,
      price: s.price,
      change: s.change,
      changePercent: s.changePercent
    }))
  });
}

const tickInterval = setInterval(tickPrices, 3000);
if (tickInterval.unref) tickInterval.unref();

module.exports = {
  generateCandleData,
  calculateTradeCharges,
  marketEvents,
  getIndianMarketStatus,
  tickPrices,
  STOCKS_DATABASE,
  MARKET_INDICES,
  USER_PORTFOLIO
};
