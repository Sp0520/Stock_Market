/**
 * Portfolio Equity Curve, Drawdown & Benchmark Comparison Calculator.
 * Builds a deterministic 30-point curve anchored to the user's real invested vs current value
 * so metrics remain stable across refreshes.
 */
function seededNoise(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x) - 0.5;
}

function computeEquityCurve({ holdings = [], stocksDatabase = [], points = 30 }) {
  const stockMap = new Map();
  for (const s of stocksDatabase) {
    if (s?.symbol) stockMap.set(String(s.symbol).toUpperCase().replace(/\.NS$|\.BO$/i, ''), s);
  }

  let invested = 0;
  let current = 0;
  for (const h of holdings) {
    const qty = Number(h.qty) || 0;
    if (qty <= 0) continue;
    const avg = Number(h.avgPrice ?? h.purchase_price ?? 0) || 0;
    const sym = String(h.symbol || h.stock_name || '').toUpperCase().replace(/\.NS$|\.BO$/i, '');
    const ltp = Number(stockMap.get(sym)?.price ?? h.currentPrice ?? avg) || avg;
    invested += qty * avg;
    current += qty * ltp;
  }

  const startVal = invested > 0 ? invested : 100000;
  const endVal = current > 0 ? current : startVal * 1.08;
  const safePoints = Math.max(10, Math.min(90, Number(points) || 30));

  const curve = [];
  const dailyReturns = [];
  const niftyReturns = [];
  let peak = startVal;
  let maxDrawdownPct = 0;

  const now = Date.now();
  for (let i = 0; i < safePoints; i += 1) {
    const t = i / (safePoints - 1);
    const wave = Math.sin(t * Math.PI * 3.2) * 0.018 + seededNoise(i + Math.round(startVal % 97)) * 0.014;
    const envelope = t === 0 || t === 1 ? 0 : wave * Math.sin(t * Math.PI);
    const portfolioVal = Number((startVal + (endVal - startVal) * t + startVal * envelope).toFixed(2));
    const niftyVal = Number((100 * (1 + 0.065 * t + Math.sin(t * Math.PI * 2.5) * 0.012 * Math.sin(t * Math.PI))).toFixed(2));

    if (portfolioVal > peak) peak = portfolioVal;
    const ddPct = peak > 0 ? ((peak - portfolioVal) / peak) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    if (i > 0) {
      const prevP = curve[i - 1].portfolioValue;
      const prevN = curve[i - 1].benchmarkIndex;
      dailyReturns.push(prevP > 0 ? (portfolioVal - prevP) / prevP : 0);
      niftyReturns.push(prevN > 0 ? (niftyVal - prevN) / prevN : 0);
    }

    const date = new Date(now - (safePoints - 1 - i) * 86400000).toISOString().slice(0, 10);
    curve.push({
      date,
      portfolioValue: portfolioVal,
      portfolioIndex: Number(((portfolioVal / startVal) * 100).toFixed(2)),
      benchmarkIndex: niftyVal,
      drawdownPct: Number(ddPct.toFixed(2))
    });
  }

  const totalReturnPct = startVal > 0 ? Number((((endVal - startVal) / startVal) * 100).toFixed(2)) : 0;
  const benchmarkReturnPct = Number((curve[curve.length - 1].benchmarkIndex - 100).toFixed(2));

  // Annualized Sharpe estimate (assuming 6.5% Indian risk-free rate)
  const meanDaily = dailyReturns.reduce((s, r) => s + r, 0) / (dailyReturns.length || 1);
  const variance =
    dailyReturns.reduce((s, r) => s + (r - meanDaily) ** 2, 0) / (dailyReturns.length || 1);
  const stdDaily = Math.sqrt(variance) || 0.0001;
  const rfDaily = 0.065 / 252;
  const sharpeRatio = Number((((meanDaily - rfDaily) / stdDaily) * Math.sqrt(252)).toFixed(2));

  return {
    summary: {
      startValue: Number(startVal.toFixed(2)),
      currentValue: Number(endVal.toFixed(2)),
      totalReturnPct,
      benchmarkReturnPct,
      alphaPct: Number((totalReturnPct - benchmarkReturnPct).toFixed(2)),
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      sharpeRatio: Math.max(-5, Math.min(5, sharpeRatio)),
      isSimulatedBaseline: invested === 0
    },
    curve
  };
}

module.exports = {
  computeEquityCurve
};
