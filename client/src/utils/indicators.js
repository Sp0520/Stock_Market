/**
 * Technical indicators computed from OHLC candle close prices.
 * Returns arrays aligned index-for-index with input candles (null where insufficient history).
 */
export function computeSMA(closes, period = 20) {
  const out = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length < period) return out;
  let sum = 0;
  for (let i = 0; i < closes.length; i += 1) {
    sum += Number(closes[i]) || 0;
    if (i >= period) sum -= Number(closes[i - period]) || 0;
    if (i >= period - 1) {
      out[i] = Number((sum / period).toFixed(2));
    }
  }
  return out;
}

export function computeEMA(closes, period = 9) {
  const out = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length < period) return out;
  const k = 2 / (period + 1);
  let seed = 0;
  for (let i = 0; i < period; i += 1) seed += Number(closes[i]) || 0;
  let prev = seed / period;
  out[period - 1] = Number(prev.toFixed(2));
  for (let i = period; i < closes.length; i += 1) {
    prev = (Number(closes[i]) || 0) * k + prev * (1 - k);
    out[i] = Number(prev.toFixed(2));
  }
  return out;
}

export function computeRSI(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length <= period) return out;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = (Number(closes[i]) || 0) - (Number(closes[i - 1]) || 0);
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  out[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));

  for (let i = period + 1; i < closes.length; i += 1) {
    const diff = (Number(closes[i]) || 0) - (Number(closes[i - 1]) || 0);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
  }
  return out;
}

export function computeBollingerBands(closes, period = 20, multiplier = 2) {
  const n = closes.length;
  const upper = new Array(n).fill(null);
  const middle = new Array(n).fill(null);
  const lower = new Array(n).fill(null);
  if (period <= 0 || n < period) return { upper, middle, lower };

  for (let i = period - 1; i < n; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += Number(closes[j]) || 0;
    const mean = sum / period;
    let sqSum = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = (Number(closes[j]) || 0) - mean;
      sqSum += d * d;
    }
    const std = Math.sqrt(sqSum / period);
    middle[i] = Number(mean.toFixed(2));
    upper[i] = Number((mean + multiplier * std).toFixed(2));
    lower[i] = Number((mean - multiplier * std).toFixed(2));
  }
  return { upper, middle, lower };
}

export function computeMACD(closes, fast = 12, slow = 26, signalPeriod = 9) {
  const n = closes.length;
  const macd = new Array(n).fill(null);
  const signal = new Array(n).fill(null);
  const histogram = new Array(n).fill(null);
  if (n < slow) return { macd, signal, histogram };

  const emaFast = computeEMA(closes, fast);
  const emaSlow = computeEMA(closes, slow);

  const validMacd = [];
  const validIdx = [];
  for (let i = 0; i < n; i += 1) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const v = Number((emaFast[i] - emaSlow[i]).toFixed(2));
      macd[i] = v;
      validMacd.push(v);
      validIdx.push(i);
    }
  }

  const sigSeries = computeEMA(validMacd, signalPeriod);
  for (let k = 0; k < validIdx.length; k += 1) {
    const idx = validIdx[k];
    if (sigSeries[k] !== null) {
      signal[idx] = sigSeries[k];
      histogram[idx] = Number((macd[idx] - sigSeries[k]).toFixed(2));
    }
  }

  return { macd, signal, histogram };
}
