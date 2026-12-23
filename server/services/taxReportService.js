/**
 * Indian Equity Capital Gains Tax Estimator (FY 2024-25+ Union Budget rates).
 * - STCG (holding <= 365 days): 20%
 * - LTCG (holding > 365 days): 12.5% on gains exceeding ₹1,25,000/FY
 * Note: Estimates are informational only and not tax advice.
 */
const STCG_RATE = 0.20;
const LTCG_RATE = 0.125;
const LTCG_EXEMPTION_INR = 125000;

function normalizeSym(sym) {
  return String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
}

function computeTaxReport(holdings = [], stocksDatabase = [], now = new Date()) {
  const stockMap = new Map();
  for (const s of stocksDatabase) {
    if (s?.symbol) stockMap.set(normalizeSym(s.symbol), s);
  }

  let totalInvested = 0;
  let totalCurrentValue = 0;
  let unrealizedStcg = 0;
  let unrealizedLtcg = 0;

  const lots = holdings
    .filter((h) => Number(h.qty) > 0)
    .map((h) => {
      const sym = normalizeSym(h.symbol || h.stock_name);
      const qty = Number(h.qty) || 0;
      const buyPrice = Number(h.avgPrice ?? h.purchase_price ?? 0) || 0;
      const stock = stockMap.get(sym);
      const ltp = Number(stock?.price ?? h.currentPrice ?? buyPrice) || buyPrice;

      const invested = qty * buyPrice;
      const currentValue = qty * ltp;
      const gain = currentValue - invested;

      const purchaseDate = h.purchase_date ? new Date(h.purchase_date) : null;
      const holdingDays =
        purchaseDate && !Number.isNaN(purchaseDate.getTime())
          ? Math.max(0, Math.floor((now.getTime() - purchaseDate.getTime()) / (1000 * 60 * 60 * 24)))
          : 180; // conservative STCG default when acquisition date is absent

      const term = holdingDays > 365 ? 'LTCG' : 'STCG';
      totalInvested += invested;
      totalCurrentValue += currentValue;
      if (term === 'LTCG') unrealizedLtcg += gain;
      else unrealizedStcg += gain;

      return {
        symbol: sym,
        qty,
        avgBuyPrice: Number(buyPrice.toFixed(2)),
        currentPrice: Number(ltp.toFixed(2)),
        investedValue: Number(invested.toFixed(2)),
        currentValue: Number(currentValue.toFixed(2)),
        unrealizedGain: Number(gain.toFixed(2)),
        holdingDays,
        taxTerm: term
      };
    });

  const taxableStcg = Math.max(0, unrealizedStcg);
  const taxableLtcg = Math.max(0, unrealizedLtcg - LTCG_EXEMPTION_INR);
  const estimatedStcgTax = Number((taxableStcg * STCG_RATE).toFixed(2));
  const estimatedLtcgTax = Number((taxableLtcg * LTCG_RATE).toFixed(2));

  return {
    generatedAt: now.toISOString(),
    disclaimer: 'Estimated unrealized capital gains only. Consult a Chartered Accountant for actual tax filing.',
    ratesApplied: {
      stcgRatePct: STCG_RATE * 100,
      ltcgRatePct: LTCG_RATE * 100,
      ltcgExemptionInr: LTCG_EXEMPTION_INR
    },
    summary: {
      totalInvested: Number(totalInvested.toFixed(2)),
      totalCurrentValue: Number(totalCurrentValue.toFixed(2)),
      totalUnrealizedPnL: Number((totalCurrentValue - totalInvested).toFixed(2)),
      unrealizedStcg: Number(unrealizedStcg.toFixed(2)),
      unrealizedLtcg: Number(unrealizedLtcg.toFixed(2)),
      estimatedStcgTax,
      estimatedLtcgTax,
      estimatedTotalTax: Number((estimatedStcgTax + estimatedLtcgTax).toFixed(2))
    },
    lots
  };
}

module.exports = {
  computeTaxReport,
  STCG_RATE,
  LTCG_RATE,
  LTCG_EXEMPTION_INR
};
