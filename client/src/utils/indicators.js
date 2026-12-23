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
