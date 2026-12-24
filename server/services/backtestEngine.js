/**
 * Historical Strategy Backtesting Engine
 * Simulates long-only equity strategies on OHLC candle arrays.
 */

function computeSmaSeries(closes, period) {
  const out = new Array(closes.length).fill(null);
  let sum = 0;
  for (let i = 0; i < closes.length; i += 1) {
    sum += closes[i];
    if (i >= period) sum -= closes[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function computeEmaSeries(closes, period) {
  const out = new Array(closes.length).fill(null);
  if (closes.length < period) return out;
  const k = 2 / (period + 1);
  let ema = closes.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = ema;
  for (let i = period; i < closes.length; i += 1) {
    ema = closes[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function computeRsiSeries(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

function computeMacdSeries(closes) {
  const ema12 = computeEmaSeries(closes, 12);
  const ema26 = computeEmaSeries(closes, 26);
  const macdLine = closes.map((_, i) =>
    ema12[i] !== null && ema26[i] !== null ? ema12[i] - ema26[i] : null
  );
  const validStart = macdLine.findIndex((v) => v !== null);
  const signalLine = new Array(closes.length).fill(null);
  if (validStart !== -1) {
    const sub = macdLine.slice(validStart);
    const sig = computeEmaSeries(sub, 9);
    for (let i = 0; i < sig.length; i += 1) {
      signalLine[validStart + i] = sig[i];
    }
  }
  return { macdLine, signalLine };
}

function generateDeterministicCandles(basePrice = 1000, count = 180) {
  const candles = [];
  let price = Math.max(20, Number(basePrice) || 1000) * 0.88;
  const now = Date.now();
  for (let i = count - 1; i >= 0; i -= 1) {
    const t = new Date(now - i * 86400000).toISOString().slice(0, 10);
    const wave = Math.sin(i * 0.21) * 0.014 + Math.cos(i * 0.08) * 0.009 + 0.0008;
    const open = price;
    const close = Math.max(10, open * (1 + wave));
    const high = Math.max(open, close) * 1.009;
    const low = Math.min(open, close) * 0.991;
    candles.push({
      date: t,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: Math.round(150000 + Math.abs(Math.sin(i)) * 450000)
    });
    price = close;
  }
  return candles;
}

const VALID_STRATEGIES = new Set([
  'SMA_CROSS',
  'EMA_CROSS',
  'RSI_MEAN_REVERSION',
  'MACD_SIGNAL'
]);

function runBacktest({
  candles,
  strategy = 'SMA_CROSS',
  initialCapital = 100000,
  feeRate = 0.001
}) {
  const cleanStrategy = String(strategy || 'SMA_CROSS').toUpperCase().trim();
  if (!VALID_STRATEGIES.has(cleanStrategy)) {
    throw new Error(`Unsupported strategy. Choose one of: ${Array.from(VALID_STRATEGIES).join(', ')}`);
  }
  if (!Array.isArray(candles) || candles.length < 30) {
    throw new Error('At least 30 candles are required to run a backtest.');
  }

  const capitalStart = Math.max(1000, Number(initialCapital) || 100000);
  const closes = candles.map((c) => Number(c.close));

  const sma9 = computeSmaSeries(closes, 9);
  const sma20 = computeSmaSeries(closes, 20);
  const ema9 = computeEmaSeries(closes, 9);
  const ema21 = computeEmaSeries(closes, 21);
  const rsi14 = computeRsiSeries(closes, 14);
  const { macdLine, signalLine } = computeMacdSeries(closes);

  let cash = capitalStart;
  let shares = 0;
  let entryPrice = 0;
  let entryDate = null;
  let peakEquity = capitalStart;
  let maxDrawdownPct = 0;
  const trades = [];
  const equityCurve = [];
  const dailyReturns = [];
  let prevEquity = capitalStart;

  for (let i = 1; i < candles.length; i += 1) {
    const price = closes[i];
    const date = candles[i].date || `Day ${i}`;
    let buySignal = false;
    let sellSignal = false;

    if (cleanStrategy === 'SMA_CROSS') {
      if (sma9[i - 1] !== null && sma20[i - 1] !== null && sma9[i] !== null && sma20[i] !== null) {
        if (sma9[i - 1] <= sma20[i - 1] && sma9[i] > sma20[i]) buySignal = true;
        if (sma9[i - 1] >= sma20[i - 1] && sma9[i] < sma20[i]) sellSignal = true;
      }
    } else if (cleanStrategy === 'EMA_CROSS') {
      if (ema9[i - 1] !== null && ema21[i - 1] !== null && ema9[i] !== null && ema21[i] !== null) {
        if (ema9[i - 1] <= ema21[i - 1] && ema9[i] > ema21[i]) buySignal = true;
        if (ema9[i - 1] >= ema21[i - 1] && ema9[i] < ema21[i]) sellSignal = true;
      }
    } else if (cleanStrategy === 'RSI_MEAN_REVERSION') {
      if (rsi14[i] !== null) {
        if (rsi14[i] < 32) buySignal = true;
        if (rsi14[i] > 68) sellSignal = true;
      }
    } else if (cleanStrategy === 'MACD_SIGNAL') {
      if (
        macdLine[i - 1] !== null &&
        signalLine[i - 1] !== null &&
        macdLine[i] !== null &&
        signalLine[i] !== null
      ) {
        if (macdLine[i - 1] <= signalLine[i - 1] && macdLine[i] > signalLine[i]) buySignal = true;
        if (macdLine[i - 1] >= signalLine[i - 1] && macdLine[i] < signalLine[i]) sellSignal = true;
      }
    }

    if (buySignal && shares === 0 && cash > price) {
      const affordable = Math.floor(cash / (price * (1 + feeRate)));
      if (affordable > 0) {
        const cost = affordable * price * (1 + feeRate);
        cash -= cost;
        shares = affordable;
        entryPrice = price;
        entryDate = date;
      }
    } else if (sellSignal && shares > 0) {
      const proceeds = shares * price * (1 - feeRate);
      const grossCost = shares * entryPrice * (1 + feeRate);
      const pnl = proceeds - grossCost;
      const returnPct = ((price - entryPrice) / entryPrice) * 100;
      trades.push({
        entryDate,
        exitDate: date,
        qty: shares,
        entryPrice: Number(entryPrice.toFixed(2)),
        exitPrice: Number(price.toFixed(2)),
        pnl: Number(pnl.toFixed(2)),
        returnPct: Number(returnPct.toFixed(2))
      });
      cash += proceeds;
      shares = 0;
      entryPrice = 0;
      entryDate = null;
    }

    const equity = cash + shares * price;
    if (equity > peakEquity) peakEquity = equity;
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    if (prevEquity > 0) {
      dailyReturns.push((equity - prevEquity) / prevEquity);
    }
    prevEquity = equity;

    equityCurve.push({
      date,
      equity: Number(equity.toFixed(2)),
      price: Number(price.toFixed(2))
    });
  }

  // Close open position at last candle for final valuation
  const lastPrice = closes[closes.length - 1];
  const finalCapital = cash + shares * lastPrice;
  const totalReturnPct = ((finalCapital - capitalStart) / capitalStart) * 100;
  const buyAndHoldReturnPct = ((lastPrice - closes[0]) / closes[0]) * 100;

  const winningTrades = trades.filter((t) => t.pnl > 0).length;
  const losingTrades = trades.filter((t) => t.pnl <= 0).length;
  const winRatePct = trades.length > 0 ? (winningTrades / trades.length) * 100 : 0;

  // Annualized Sharpe ratio (assuming 252 trading days, 6% risk-free rate)
  const meanDaily = dailyReturns.length
    ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
    : 0;
  const variance = dailyReturns.length > 1
    ? dailyReturns.reduce((acc, r) => acc + (r - meanDaily) ** 2, 0) / (dailyReturns.length - 1)
    : 0;
  const stdDaily = Math.sqrt(variance);
  const rfDaily = 0.06 / 252;
  const sharpeRatio = stdDaily > 0 ? ((meanDaily - rfDaily) / stdDaily) * Math.sqrt(252) : 0;

  return {
    strategy: cleanStrategy,
    candlesTested: candles.length,
    initialCapital: Number(capitalStart.toFixed(2)),
    finalCapital: Number(finalCapital.toFixed(2)),
    netProfit: Number((finalCapital - capitalStart).toFixed(2)),
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    buyAndHoldReturnPct: Number(buyAndHoldReturnPct.toFixed(2)),
    alphaPct: Number((totalReturnPct - buyAndHoldReturnPct).toFixed(2)),
    totalTrades: trades.length,
    winningTrades,
    losingTrades,
    winRatePct: Number(winRatePct.toFixed(1)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(2)),
    openPositionShares: shares,
    trades: trades.slice(-50),
    equityCurve: equityCurve.length > 90
      ? equityCurve.filter((_, idx) => idx % Math.ceil(equityCurve.length / 90) === 0 || idx === equityCurve.length - 1)
      : equityCurve
  };
}

module.exports = {
  VALID_STRATEGIES,
  generateDeterministicCandles,
  runBacktest
};
