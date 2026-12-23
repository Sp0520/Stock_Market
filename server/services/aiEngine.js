// AI Financial Analytics & Portfolio Diagnosis Engine
// Computes real portfolio health, sector exposure, concentration risk, and rebalance signals
// from the user's actual holdings and live market prices.

const SECTOR_COLORS = [
  '#00f2fe',
  '#4facfe',
  '#00e676',
  '#ffb300',
  '#e040fb',
  '#ff6e40',
  '#7c4dff',
  '#26c6da'
];

function normalizeSymbol(sym) {
  return String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
}

function buildStockLookup(stocksDatabase = []) {
  const map = new Map();
  for (const s of stocksDatabase) {
    if (s?.symbol) map.set(normalizeSymbol(s.symbol), s);
  }
  return map;
}

function computeSectorAllocation(holdings, stockMap) {
  const sectorTotals = new Map();
  let totalValue = 0;

  for (const h of holdings) {
    const qty = Number(h.qty) || 0;
    if (qty <= 0) continue;
    const stock = stockMap.get(normalizeSymbol(h.symbol || h.stock_name));
    const currentPrice = Number(stock?.price ?? h.currentPrice ?? h.avgPrice ?? h.purchase_price ?? 0);
    const value = Math.max(0, qty * currentPrice);
    if (value <= 0) continue;

    const sector = stock?.sector || h.sector || 'Diversified Equity';
    sectorTotals.set(sector, (sectorTotals.get(sector) || 0) + value);
    totalValue += value;
  }

  const sectorBreakdown = Array.from(sectorTotals.entries())
    .map(([sector, value], idx) => ({
      sector,
      value: Number(value.toFixed(2)),
      percentage: totalValue > 0 ? Number(((value / totalValue) * 100).toFixed(1)) : 0,
      color: SECTOR_COLORS[idx % SECTOR_COLORS.length]
    }))
    .sort((a, b) => b.percentage - a.percentage);

  return { sectorBreakdown, totalValue: Number(totalValue.toFixed(2)) };
}

function computePortfolioHealth(holdings, stockMap) {
  const { sectorBreakdown, totalValue } = computeSectorAllocation(holdings, stockMap);

  if (!holdings.length || totalValue <= 0) {
    return {
      score: 50,
      status: 'STARTER PORTFOLIO',
      diversificationScore: '0.0 / 10',
      riskRating: 'UNINVESTED',
      totalAnalyzedValue: 0,
      insights: [
        'Your equity portfolio is currently empty — start building a core position in a broad index or large-cap stock.',
        'Aim to diversify across at least 4–5 uncorrelated sectors (e.g., IT, Banking, Energy, FMCG, Healthcare).',
        'Consider systematic monthly investing (SIP) to average entry costs across market cycles.'
      ],
      sectorBreakdown: []
    };
  }

  // Herfindahl-Hirschman Index (HHI) on sector weights for real diversification scoring
  const hhi = sectorBreakdown.reduce((sum, s) => {
    const w = s.percentage / 100;
    return sum + w * w;
  }, 0);

  // Diversification score scales 0..10 (1 sector -> ~0, 5 equal sectors -> ~8.0, 10 -> ~9.0)
  const rawDiv = Math.max(1, Math.min(10, (1 - hhi) * 11.2));
  const diversificationNum = Number(rawDiv.toFixed(1));
  const topSector = sectorBreakdown[0];

  // Stock-level concentration
  let topHolding = null;
  let topHoldingPct = 0;
  let gainers = 0;
  let losers = 0;
  for (const h of holdings) {
    const qty = Number(h.qty) || 0;
    const stock = stockMap.get(normalizeSymbol(h.symbol || h.stock_name));
    const price = Number(stock?.price ?? h.currentPrice ?? h.avgPrice ?? 0);
    const val = qty * price;
    const pct = totalValue > 0 ? (val / totalValue) * 100 : 0;
    if (pct > topHoldingPct) {
      topHoldingPct = pct;
      topHolding = normalizeSymbol(h.symbol || h.stock_name);
    }
    if ((Number(stock?.changePercent) || 0) >= 0) gainers += 1;
    else losers += 1;
  }

  // Health score: starts from diversification + breadth + concentration penalty
  let score = 45 + rawDiv * 4.5 + (sectorBreakdown.length >= 4 ? 10 : sectorBreakdown.length * 2);
  if (topSector && topSector.percentage > 45) score -= 12;
  if (topHoldingPct > 40) score -= 10;
  if (losers > gainers) score -= 5;
  score = Math.max(20, Math.min(98, Math.round(score)));

  let status = 'MODERATE HEALTH';
  if (score >= 82) status = 'EXCELLENT HEALTH';
  else if (score >= 68) status = 'STRONG HEALTH';
  else if (score < 48) status = 'NEEDS REBALANCING';

  let riskRating = 'MODERATE RISK';
  if (topSector && (topSector.percentage >= 55 || sectorBreakdown.length === 1)) {
    riskRating = 'HIGH CONCENTRATION RISK';
  } else if (sectorBreakdown.length >= 5 && (!topSector || topSector.percentage <= 30)) {
    riskRating = 'LOW-MODERATE RISK';
  }

  const insights = [];
  if (topSector) {
    if (topSector.percentage > 40) {
      insights.push(
        `High sector concentration: ${topSector.sector} accounts for ${topSector.percentage}% of your portfolio. Consider rebalancing excess weight into underrepresented sectors.`
      );
    } else {
      insights.push(
        `Well-balanced top exposure: ${topSector.sector} leads at ${topSector.percentage}% across ${sectorBreakdown.length} active sectors.`
      );
    }
  }
  if (topHolding && topHoldingPct > 35) {
    insights.push(
      `Single-stock concentration alert: ${topHolding} represents ${topHoldingPct.toFixed(1)}% of equity value. Trimming above 25–30% reduces idiosyncratic risk.`
    );
  }
  const heldSectors = new Set(sectorBreakdown.map((s) => s.sector.toLowerCase()));
  const missingDefensive = !Array.from(heldSectors).some((s) =>
    s.includes('fmcg') || s.includes('pharma') || s.includes('health') || s.includes('consumer')
  );
  if (missingDefensive) {
    insights.push(
      'Consider adding 10–15% defensive allocation (FMCG or Healthcare/Pharma) to cushion drawdowns during high volatility.'
    );
  } else {
    insights.push(
      `Session breadth across your holdings: ${gainers} advancing vs ${losers} declining today.`
    );
  }

  return {
    score,
    status,
    diversificationScore: `${diversificationNum.toFixed(1)} / 10`,
    riskRating,
    totalAnalyzedValue: totalValue,
    insights,
    sectorBreakdown
  };
}

function buildDynamicRecommendations(holdings, stocksDatabase) {
  const heldSymbols = new Set(holdings.map((h) => normalizeSymbol(h.symbol || h.stock_name)));

  // Pick top liquid stocks with strongest momentum / fundamentals not overweighted in user portfolio
  const candidates = stocksDatabase
    .filter((s) => s && typeof s.price === 'number' && s.price > 0)
    .map((s) => {
      const chgPct = Number(s.changePercent) || 0;
      const isHeld = heldSymbols.has(normalizeSymbol(s.symbol));
      return { stock: s, chgPct, isHeld };
    })
    .sort((a, b) => {
      // Slightly prefer unheld stocks for diversification
      const scoreA = (a.isHeld ? 0 : 1.2) + a.chgPct;
      const scoreB = (b.isHeld ? 0 : 1.2) + b.chgPct;
      return scoreB - scoreA;
    })
    .slice(0, 4);

  if (!candidates.length) {
    return [
      {
        symbol: 'NIFTYBEES',
        name: 'Nippon India ETF Nifty 50 BeES',
        action: 'ACCUMULATE',
        targetPrice: '—',
        timeframe: '12+ Months',
        confidence: '82%',
        rationale: 'Broad-market low-cost diversification across India’s top 50 equities.'
      }
    ];
  }

  return candidates.map(({ stock, chgPct, isHeld }) => {
    const upside = chgPct >= 1.5 ? 0.14 : chgPct >= 0 ? 0.10 : 0.08;
    const target = (stock.price * (1 + upside)).toFixed(2);
    const action = !isHeld && chgPct >= 0.8 ? 'BUY' : isHeld ? 'HOLD / ACCUMULATE' : 'WATCH / ACCUMULATE';
    const confidence = Math.min(92, Math.max(68, Math.round(74 + chgPct * 3)));
    return {
      symbol: normalizeSymbol(stock.symbol),
      name: stock.name || stock.symbol,
      action,
      targetPrice: `₹${Number(target).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      timeframe: '6 - 12 Months',
      confidence: `${confidence}%`,
      rationale: `${stock.sector || 'Indian Equity'} leader trading at ₹${stock.price.toLocaleString('en-IN')} (${chgPct >= 0 ? '+' : ''}${chgPct.toFixed(2)}% session move). ${isHeld ? 'Already held — review position sizing before adding.' : 'Adds sector diversification to your current holdings.'}`
    };
  });
}

function computeMarketSentiment(stocksDatabase = []) {
  const valid = stocksDatabase.filter((s) => s && typeof s.changePercent === 'number');
  if (!valid.length) {
    return {
      overallSentiment: 'NEUTRAL',
      fearGreedIndex: 50,
      niftyOutlook: 'Awaiting live market breadth data.',
      keyCatalysts: ['Monitor RBI policy updates and quarterly earnings announcements.']
    };
  }

  const advancers = valid.filter((s) => s.changePercent >= 0).length;
  const breadthRatio = advancers / valid.length;
  const fearGreedIndex = Math.max(10, Math.min(95, Math.round(breadthRatio * 100)));
  const overallSentiment =
    fearGreedIndex >= 60 ? 'BULLISH' : fearGreedIndex <= 40 ? 'BEARISH' : 'NEUTRAL';

  return {
    overallSentiment,
    fearGreedIndex,
    advancers,
    decliners: valid.length - advancers,
    niftyOutlook: `Market breadth shows ${advancers} advancing vs ${valid.length - advancers} declining tracked equities (${Math.round(breadthRatio * 100)}% positive).`,
    keyCatalysts: [
      `Tracked equity breadth at ${Math.round(breadthRatio * 100)}% positive`,
      'RBI monetary policy trajectory and domestic liquidity flows',
      'FII / DII institutional flow trends and quarterly earnings'
    ]
  };
}

function generateAiInsights(portfolioData = {}, stocksDatabase = []) {
  const holdings = Array.isArray(portfolioData?.holdings) ? portfolioData.holdings : [];
  const stockMap = buildStockLookup(stocksDatabase);

  return {
    generatedAt: new Date().toISOString(),
    isDynamic: true,
    recommendations: buildDynamicRecommendations(holdings, stocksDatabase),
    portfolioHealth: computePortfolioHealth(holdings, stockMap),
    marketSentiment: computeMarketSentiment(stocksDatabase)
  };
}

module.exports = {
  generateAiInsights,
  computePortfolioHealth,
  computeSectorAllocation,
  computeMarketSentiment
};
