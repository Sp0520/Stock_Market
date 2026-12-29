// Pre-Trade Risk Coach
// Pure deterministic risk evaluation for paper Buy/Sell orders before execution.

const DISCLAIMER =
  'Educational risk check only — not SEBI-registered investment advice. Simulated sandbox analysis.';

function normalizeSymbol(sym) {
  return String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
}

function findStock(symbol, stocksDatabase = []) {
  const clean = normalizeSymbol(symbol);
  return stocksDatabase.find((s) => normalizeSymbol(s.symbol) === clean) || null;
}

function evaluateTradeRisk({
  order = {},
  holdings = [],
  availableBalance = 125000,
  stocksDatabase = [],
  calculateTradeCharges = null
} = {}) {
  const symbol = normalizeSymbol(order.symbol || 'RELIANCE');
  const side = String(order.side || order.type || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const qty = Math.max(0, Math.floor(Number(order.qty) || 0));
  const stock = findStock(symbol, stocksDatabase);
  const price = Number(order.price) > 0 ? Number(order.price) : Number(stock?.price || 0);
  const stopLoss = Number(order.stopLoss) > 0 ? Number(order.stopLoss) : null;
  const target = Number(order.target) > 0 ? Number(order.target) : null;
  const sector = stock?.sector || 'Diversified Equity';

  if (qty <= 0 || price <= 0) {
    return {
      valid: false,
      symbol,
      side,
      riskScore: 0,
      riskLevel: 'UNKNOWN',
      checks: [
        {
          id: 'input',
          severity: 'WARN',
          title: 'Invalid order inputs',
          detail: 'Enter a positive integer quantity and valid stock price to evaluate risk.'
        }
      ],
      summary: 'Provide a valid quantity and price to run the Pre-Trade Risk Coach.',
      disclaimer: DISCLAIMER
    };
  }

  const orderValue = Number((qty * price).toFixed(2));
  const chargesObj = typeof calculateTradeCharges === 'function'
    ? calculateTradeCharges(orderValue, side, order.orderType || 'CNC')
    : { totalCharges: Number((orderValue * 0.0012).toFixed(2)) };
  const estimatedCharges = Number((chargesObj?.totalCharges ?? chargesObj?.total ?? 0).toFixed(2));
  const chargesPct = orderValue > 0 ? Number(((estimatedCharges / orderValue) * 100).toFixed(2)) : 0;

  // Compute current portfolio value & sector totals
  let holdingsValue = 0;
  let existingSymbolValue = 0;
  let sectorValue = 0;
  for (const h of holdings) {
    const hSym = normalizeSymbol(h.symbol || h.stock_name);
    const hQty = Number(h.qty) || 0;
    if (hQty <= 0) continue;
    const hStock = findStock(hSym, stocksDatabase);
    const hPrice = Number(hStock?.price ?? h.currentPrice ?? h.avgPrice ?? h.purchase_price ?? 0);
    const hVal = Math.max(0, hQty * hPrice);
    holdingsValue += hVal;
    if (hSym === symbol) existingSymbolValue += hVal;
    if ((hStock?.sector || 'Diversified Equity') === sector) sectorValue += hVal;
  }

  const cash = Math.max(0, Number(availableBalance) || 0);
  const totalEquityBase = Math.max(orderValue, holdingsValue + cash);
  const projectedSymbolValue = side === 'BUY'
    ? existingSymbolValue + orderValue
    : Math.max(0, existingSymbolValue - orderValue);
  const projectedSectorValue = side === 'BUY'
    ? sectorValue + orderValue
    : Math.max(0, sectorValue - orderValue);

  const portfolioImpactPct = Number(((projectedSymbolValue / totalEquityBase) * 100).toFixed(1));
  const sectorAfterPct = Number(((projectedSectorValue / totalEquityBase) * 100).toFixed(1));
  const cashAfter = side === 'BUY' ? Number((cash - orderValue - estimatedCharges).toFixed(2)) : Number((cash + orderValue - estimatedCharges).toFixed(2));
  const cashAfterPct = Number(((Math.max(0, cashAfter) / totalEquityBase) * 100).toFixed(1));

  let riskScore = 15;
  const checks = [];

  // 1. Insufficient cash check (BUY)
  if (side === 'BUY' && cashAfter < 0) {
    riskScore += 35;
    checks.push({
      id: 'cash_shortfall',
      severity: 'HIGH',
      title: 'Insufficient virtual cash',
      detail: `Order value plus estimated charges exceeds available balance by ₹${Math.abs(cashAfter).toLocaleString('en-IN')}.`
    });
  } else if (side === 'BUY' && cashAfterPct < 10) {
    riskScore += 15;
    checks.push({
      id: 'low_cash_buffer',
      severity: 'MEDIUM',
      title: 'Low cash buffer after trade',
      detail: `Only ${cashAfterPct}% of portfolio capital remains in cash. Keeping 10–20% buffer helps handle volatility.`
    });
  } else {
    checks.push({
      id: 'cash_buffer_ok',
      severity: 'LOW',
      title: 'Cash buffer healthy',
      detail: `Projected cash balance after order: ₹${Math.max(0, cashAfter).toLocaleString('en-IN')} (${cashAfterPct}%).`
    });
  }

  // 2. Single-stock concentration check
  if (side === 'BUY' && portfolioImpactPct > 35) {
    riskScore += 30;
    checks.push({
      id: 'stock_concentration_high',
      severity: 'HIGH',
      title: 'High single-stock concentration',
      detail: `${symbol} would represent ${portfolioImpactPct}% of your portfolio. Consider splitting entries or capping exposure under 20%.`
    });
  } else if (side === 'BUY' && portfolioImpactPct > 20) {
    riskScore += 18;
    checks.push({
      id: 'stock_concentration_med',
      severity: 'MEDIUM',
      title: 'Elevated single-stock weight',
      detail: `${symbol} would represent ${portfolioImpactPct}% of your portfolio.`
    });
  } else if (side === 'BUY') {
    checks.push({
      id: 'stock_concentration_ok',
      severity: 'LOW',
      title: 'Position size well-balanced',
      detail: `${symbol} stays at ${portfolioImpactPct}% of your total equity base.`
    });
  }

  // 3. Sector exposure check
  if (side === 'BUY' && sectorAfterPct > 50) {
    riskScore += 22;
    checks.push({
      id: 'sector_high',
      severity: 'HIGH',
      title: 'Heavy sector concentration',
      detail: `${sector} would reach ${sectorAfterPct}% of your portfolio after this trade.`
    });
  } else if (side === 'BUY' && sectorAfterPct > 35) {
    riskScore += 12;
    checks.push({
      id: 'sector_med',
      severity: 'MEDIUM',
      title: 'Moderate sector overweight',
      detail: `${sector} exposure rises to ${sectorAfterPct}%. Diversify across uncorrelated sectors to smooth drawdowns.`
    });
  }

  // 4. Stop-loss & Risk-to-Reward check
  let riskRewardRatio = null;
  if (side === 'BUY') {
    if (!stopLoss) {
      if (portfolioImpactPct > 15) {
        riskScore += 12;
        checks.push({
          id: 'missing_sl',
          severity: 'MEDIUM',
          title: 'No stop-loss defined',
          detail: 'Adding a stop-loss helps cap downside on larger positions.'
        });
      }
    } else if (stopLoss >= price) {
      riskScore += 20;
      checks.push({
        id: 'invalid_sl',
        severity: 'HIGH',
        title: 'Stop-loss is above entry price',
        detail: `For a BUY order at ₹${price}, stop-loss (₹${stopLoss}) should be below the entry price.`
      });
    } else {
      const riskPerShare = price - stopLoss;
      const slPct = Number(((riskPerShare / price) * 100).toFixed(2));
      if (slPct > 8) {
        riskScore += 12;
        checks.push({
          id: 'wide_sl',
          severity: 'MEDIUM',
          title: 'Wide stop-loss distance',
          detail: `Stop-loss is ${slPct}% below entry (max loss ₹${(riskPerShare * qty).toLocaleString('en-IN')}).`
        });
      }
      if (target && target > price) {
        const rewardPerShare = target - price;
        riskRewardRatio = Number((rewardPerShare / riskPerShare).toFixed(2));
        if (riskRewardRatio < 1.5) {
          riskScore += 10;
          checks.push({
            id: 'low_rr',
            severity: 'MEDIUM',
            title: `Low risk-to-reward (${riskRewardRatio}:1)`,
            detail: 'Many disciplined traders look for at least 1.5:1 or 2:1 reward relative to planned risk.'
          });
        } else {
          checks.push({
            id: 'good_rr',
            severity: 'LOW',
            title: `Favorable risk-to-reward (${riskRewardRatio}:1)`,
            detail: `Planned upside (₹${(rewardPerShare * qty).toLocaleString('en-IN')}) outweighs stop-loss risk (₹${(riskPerShare * qty).toLocaleString('en-IN')}).`
          });
        }
      }
    }
  }

  // 5. Statutory charges drag check
  if (chargesPct > 0.5) {
    riskScore += 8;
    checks.push({
      id: 'high_charges_drag',
      severity: 'MEDIUM',
      title: 'High fee drag on small order',
      detail: `Estimated statutory charges (₹${estimatedCharges}) equal ${chargesPct}% of the trade value.`
    });
  } else {
    checks.push({
      id: 'charges_ok',
      severity: 'LOW',
      title: 'Reasonable charges impact',
      detail: `Estimated Indian statutory charges: ₹${estimatedCharges} (${chargesPct}%).`
    });
  }

  // 6. Trade-to-trade / BE series notice
  if (stock?.series === 'BE') {
    riskScore += 10;
    checks.push({
      id: 'be_series',
      severity: 'MEDIUM',
      title: 'Trade-to-Trade (BE) segment',
      detail: 'BE-series stocks require delivery settlement and may have lower intraday liquidity.'
    });
  }

  const finalScore = Math.max(0, Math.min(100, riskScore));
  const riskLevel = finalScore >= 60 ? 'HIGH' : finalScore >= 35 ? 'MEDIUM' : 'LOW';
  const summary =
    riskLevel === 'HIGH'
      ? `High risk detected (${finalScore}/100) for ${side} ${qty} ${symbol}. Review concentration or cash checks before placing.`
      : riskLevel === 'MEDIUM'
        ? `Moderate risk (${finalScore}/100) for ${side} ${qty} ${symbol}. Check the amber notices below.`
        : `Low risk (${finalScore}/100) for ${side} ${qty} ${symbol}. Position sizing and buffer look balanced.`;

  return {
    valid: true,
    symbol,
    side,
    qty,
    price,
    sector,
    orderValue,
    estimatedCharges,
    chargesPct,
    portfolioImpactPct,
    sectorAfterPct,
    cashAfter,
    cashAfterPct,
    riskRewardRatio,
    riskScore: finalScore,
    riskLevel,
    checks,
    summary,
    disclaimer: DISCLAIMER
  };
}

module.exports = { evaluateTradeRisk };
