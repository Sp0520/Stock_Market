const { STOCKS_DATABASE, MARKET_INDICES } = require('../data/stocksData');

const FNO_UNDERLYINGS = [
  { symbol: 'NIFTY 50', name: 'NIFTY 50 Index', exchange: 'NSE', type: 'INDEX', lotSize: 75, step: 50, baseIv: 13.8, expiryDay: 4 },
  { symbol: 'NIFTY BANK', name: 'NIFTY Bank Index', exchange: 'NSE', type: 'INDEX', lotSize: 30, step: 100, baseIv: 16.2, expiryDay: 3 },
  { symbol: 'FINNIFTY', name: 'NIFTY Financial Services', exchange: 'NSE', type: 'INDEX', lotSize: 65, step: 50, baseIv: 14.9, expiryDay: 2 },
  { symbol: 'SENSEX', name: 'BSE SENSEX 30 Index', exchange: 'BSE', type: 'INDEX', lotSize: 20, step: 100, baseIv: 13.5, expiryDay: 5 },
  { symbol: 'RELIANCE', name: 'Reliance Industries Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 250, step: 20, baseIv: 22.4, expiryDay: 4 },
  { symbol: 'TCS', name: 'Tata Consultancy Services Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 175, step: 50, baseIv: 20.1, expiryDay: 4 },
  { symbol: 'HDFCBANK', name: 'HDFC Bank Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 550, step: 20, baseIv: 19.5, expiryDay: 4 },
  { symbol: 'INFY', name: 'Infosys Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 400, step: 20, baseIv: 23.8, expiryDay: 4 },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 700, step: 20, baseIv: 21.2, expiryDay: 4 },
  { symbol: 'SBIN', name: 'State Bank of India', exchange: 'NSE', type: 'STOCK', lotSize: 750, step: 10, baseIv: 25.4, expiryDay: 4 },
  { symbol: 'TATAMOTORS', name: 'Tata Motors Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 550, step: 10, baseIv: 29.5, expiryDay: 4 },
  { symbol: 'ITC', name: 'ITC Ltd', exchange: 'NSE', type: 'STOCK', lotSize: 1600, step: 5, baseIv: 18.2, expiryDay: 4 }
];

const RISK_FREE_RATE = 0.068;

// Standard normal PDF & CDF for Black-Scholes option pricing
function normPDF(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

function normCDF(x) {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + p * absX);
  const y = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
}

function calculateBlackScholes(spot, strike, tYears, ivPercent, r = RISK_FREE_RATE) {
  const sigma = Math.max(0.05, ivPercent / 100);
  const T = Math.max(1 / 365, tYears);
  const sqrtT = Math.sqrt(T);

  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  const Nd1 = normCDF(d1);
  const Nd2 = normCDF(d2);
  const NminusD1 = normCDF(-d1);
  const NminusD2 = normCDF(-d2);
  const pdfD1 = normPDF(d1);
  const disc = Math.exp(-r * T);

  const callPrice = Math.max(0.05, spot * Nd1 - strike * disc * Nd2);
  const putPrice = Math.max(0.05, strike * disc * NminusD2 - spot * NminusD1);

  const gamma = pdfD1 / (spot * sigma * sqrtT);
  const vega = (spot * pdfD1 * sqrtT) / 100; // per 1% IV change
  const callTheta = (-(spot * pdfD1 * sigma) / (2 * sqrtT) - r * strike * disc * Nd2) / 365;
  const putTheta = (-(spot * pdfD1 * sigma) / (2 * sqrtT) + r * strike * disc * NminusD2) / 365;

  return {
    callPrice: parseFloat(callPrice.toFixed(2)),
    putPrice: parseFloat(putPrice.toFixed(2)),
    callDelta: parseFloat(Nd1.toFixed(3)),
    putDelta: parseFloat((Nd1 - 1).toFixed(3)),
    gamma: parseFloat(gamma.toFixed(5)),
    vega: parseFloat(vega.toFixed(2)),
    callTheta: parseFloat(callTheta.toFixed(2)),
    putTheta: parseFloat(putTheta.toFixed(2))
  };
}

function formatExpiryDate(date) {
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getExpiriesForUnderlying(cfg) {
  const now = new Date();
  const expiries = [];

  if (cfg.type === 'INDEX') {
    // Next 3 weekly expiries on cfg.expiryDay + next monthly last Thursday
    const targetDay = cfg.expiryDay ?? 4;
    const d = new Date(now);
    const diff = (targetDay - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);

    for (let i = 0; i < 4; i++) {
      const expDate = new Date(d);
      expDate.setDate(d.getDate() + i * 7);
      const days = Math.max(1, Math.ceil((expDate - now) / (1000 * 60 * 60 * 24)));
      expiries.push({
        label: formatExpiryDate(expDate),
        daysToExpiry: days,
        kind: i === 3 ? 'MONTHLY' : 'WEEKLY'
      });
    }
  } else {
    // Stock options expire on last Thursday of current & next 2 months
    for (let mOffset = 0; mOffset < 3; mOffset++) {
      const year = now.getFullYear();
      const month = now.getMonth() + mOffset;
      const lastDay = new Date(year, month + 1, 0);
      while (lastDay.getDay() !== 4) {
        lastDay.setDate(lastDay.getDate() - 1);
      }
      if (lastDay <= now) continue;
      const days = Math.max(1, Math.ceil((lastDay - now) / (1000 * 60 * 60 * 24)));
      expiries.push({
        label: formatExpiryDate(lastDay),
        daysToExpiry: days,
        kind: 'MONTHLY'
      });
    }
  }

  return expiries;
}

function computeDynamicStep(spot) {
  if (spot >= 10000) return 100;
  if (spot >= 4000) return 50;
  if (spot >= 1500) return 20;
  if (spot >= 500) return 10;
  if (spot >= 150) return 5;
  if (spot >= 40) return 2.5;
  return 1;
}

function computeDynamicLotSize(spot) {
  const safeSpot = Math.max(10, spot || 250);
  const raw = Math.round(600000 / safeSpot); // ~₹6 Lakh SEBI/NSE F&O contract value target
  const rounded = raw >= 1000
    ? Math.round(raw / 250) * 250
    : raw >= 200
      ? Math.round(raw / 50) * 50
      : Math.round(raw / 25) * 25;
  return Math.min(5000, Math.max(10, rounded || 25));
}

function getFallbackSpotPrice(symbol) {
  const upper = (symbol || '').toUpperCase().trim();
  const clean = upper.replace(/\.(NS|BO)$/, '');
  const stock = STOCKS_DATABASE.find(s => s.symbol.toUpperCase() === upper || s.symbol.toUpperCase() === clean);
  if (stock) return stock.price;
  const idx = MARKET_INDICES.find(m => m.symbol.toUpperCase() === upper);
  if (idx) return idx.price;
  return 250;
}

// Deterministic pseudo-random based on symbol + strike so OI looks realistic and stable across ticks
function deterministicNoise(seedNum) {
  const x = Math.sin(seedNum * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function buildOptionChain({ symbol, spotPrice, expiryLabel, underlyingMeta = null }) {
  const upper = (symbol || 'NIFTY 50').toUpperCase().trim();
  const preset = FNO_UNDERLYINGS.find(u => u.symbol === upper);
  const spot = spotPrice && spotPrice > 0 ? spotPrice : getFallbackSpotPrice(upper);

  const cfg = preset ? { ...preset, displaySymbol: preset.symbol } : {
    symbol: upper,
    displaySymbol: (underlyingMeta && underlyingMeta.displaySymbol) || upper.replace(/\.(NS|BO)$/, ''),
    name: (underlyingMeta && underlyingMeta.name) || `${upper.replace(/\.(NS|BO)$/, '')} F&O`,
    exchange: (underlyingMeta && underlyingMeta.exchange) || (upper.endsWith('.BO') ? 'BSE' : 'NSE'),
    type: 'STOCK',
    lotSize: computeDynamicLotSize(spot),
    step: computeDynamicStep(spot),
    baseIv: 24.5,
    expiryDay: 4
  };

  const expiries = getExpiriesForUnderlying(cfg);
  const selectedExp = expiries.find(e => e.label === expiryLabel) || expiries[0];
  const tYears = selectedExp.daysToExpiry / 365;

  const atmStrike = parseFloat((Math.round(spot / cfg.step) * cfg.step).toFixed(2));
  const strikesCountSide = 10; // 21 strikes total
  const chain = [];

  let totalCallOi = 0;
  let totalPutOi = 0;

  for (let i = -strikesCountSide; i <= strikesCountSide; i++) {
    const strike = parseFloat((atmStrike + i * cfg.step).toFixed(2));
    if (strike <= 0) continue;

    const moneyness = Math.abs(strike - spot) / spot;
    // Volatility smile: OTM wings carry slightly higher IV
    const ivCall = parseFloat((cfg.baseIv + moneyness * 42 + (i > 0 ? 0.6 : 0)).toFixed(2));
    const ivPut = parseFloat((cfg.baseIv + moneyness * 48 + (i < 0 ? 1.1 : 0)).toFixed(2));

    const bsCall = calculateBlackScholes(spot, strike, tYears, ivCall);
    const bsPut = calculateBlackScholes(spot, strike, tYears, ivPut);

    // Round-number strikes attract higher OI walls
    const roundBoost = strike % (cfg.step * 5) === 0 ? 1.85 : strike % (cfg.step * 2) === 0 ? 1.3 : 1.0;
    const baseOiScale = cfg.type === 'INDEX' ? 4500000 : 850000;

    // Calls build heavier OI at or above spot; Puts build heavier OI at or below spot
    const callDistanceWeight = Math.exp(-Math.pow((i - 2) / 5.5, 2));
    const putDistanceWeight = Math.exp(-Math.pow((i + 2) / 5.5, 2));

    const callOi = Math.round(baseOiScale * callDistanceWeight * roundBoost * (0.75 + 0.5 * deterministicNoise(strike + 1)));
    const putOi = Math.round(baseOiScale * putDistanceWeight * roundBoost * (0.75 + 0.5 * deterministicNoise(strike + 2)));

    const callChgOi = Math.round(callOi * (deterministicNoise(strike + 3) - 0.35) * 0.18);
    const putChgOi = Math.round(putOi * (deterministicNoise(strike + 4) - 0.32) * 0.18);

    totalCallOi += callOi;
    totalPutOi += putOi;

    chain.push({
      strike,
      isAtm: strike === atmStrike,
      ce: {
        ltp: bsCall.callPrice,
        iv: ivCall,
        delta: bsCall.callDelta,
        gamma: bsCall.gamma,
        theta: bsCall.callTheta,
        vega: bsCall.vega,
        oi: callOi,
        chgOi: callChgOi,
        volume: Math.round(callOi * (0.6 + deterministicNoise(strike + 5))),
        inTheMoney: strike < spot
      },
      pe: {
        ltp: bsPut.putPrice,
        iv: ivPut,
        delta: bsPut.putDelta,
        gamma: bsPut.gamma,
        theta: bsPut.putTheta,
        vega: bsPut.vega,
        oi: putOi,
        chgOi: putChgOi,
        volume: Math.round(putOi * (0.6 + deterministicNoise(strike + 6))),
        inTheMoney: strike > spot
      }
    });
  }

  // Compute Max Pain strike (minimum total intrinsic payout to option buyers)
  let maxPainStrike = atmStrike;
  let minPayout = Infinity;
  for (const candidate of chain) {
    let payout = 0;
    for (const row of chain) {
      if (candidate.strike > row.strike) {
        payout += (candidate.strike - row.strike) * row.ce.oi;
      } else if (candidate.strike < row.strike) {
        payout += (row.strike - candidate.strike) * row.pe.oi;
      }
    }
    if (payout < minPayout) {
      minPayout = payout;
      maxPainStrike = candidate.strike;
    }
  }

  // Build Near, Next, Far Month Futures contracts
  const now = new Date();
  const futures = [0, 1, 2].map((mOffset) => {
    const d = new Date(now.getFullYear(), now.getMonth() + mOffset + 1, 0);
    while (d.getDay() !== 4) d.setDate(d.getDate() - 1);
    const days = Math.max(2, Math.ceil((d - now) / (1000 * 60 * 60 * 24)));
    const T = days / 365;
    const futPrice = parseFloat((spot * Math.exp(RISK_FREE_RATE * T)).toFixed(2));
    const basis = parseFloat((futPrice - spot).toFixed(2));
    const basisPct = parseFloat(((basis / spot) * 100).toFixed(2));
    const contractValue = parseFloat((futPrice * cfg.lotSize).toFixed(2));
    const marginRate = cfg.type === 'INDEX' ? 0.16 : 0.22;
    const marginRequired = parseFloat((contractValue * marginRate).toFixed(2));

    return {
      contractLabel: `${cfg.symbol} ${d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()} FUT`,
      seriesTag: mOffset === 0 ? 'NEAR MONTH' : mOffset === 1 ? 'NEXT MONTH' : 'FAR MONTH',
      expiry: formatExpiryDate(d),
      daysToExpiry: days,
      price: futPrice,
      basis,
      basisPct,
      lotSize: cfg.lotSize,
      contractValue,
      marginRequired,
      oi: Math.round((cfg.type === 'INDEX' ? 12000000 : 3500000) / (mOffset + 1) * (0.85 + 0.3 * deterministicNoise(spot + mOffset)))
    };
  });

  const pcr = totalCallOi > 0 ? parseFloat((totalPutOi / totalCallOi).toFixed(2)) : 1.0;

  return {
    symbol: cfg.symbol,
    displaySymbol: cfg.displaySymbol,
    name: cfg.name,
    exchange: cfg.exchange,
    type: cfg.type,
    lotSize: cfg.lotSize,
    step: cfg.step,
    spotPrice: parseFloat(spot.toFixed(2)),
    atmStrike,
    pcr,
    maxPain: maxPainStrike,
    totalCallOi,
    totalPutOi,
    expiries,
    selectedExpiry: selectedExp.label,
    daysToExpiry: selectedExp.daysToExpiry,
    chain,
    futures
  };
}

function calculateFnoCharges({ instrumentType = 'OPT', side = 'BUY', lots = 1, lotSize = 75, price = 100 }) {
  const numLots = Math.max(1, parseInt(lots, 10) || 1);
  const qty = numLots * lotSize;
  const turnover = parseFloat((qty * price).toFixed(2));
  const brokerage = 20.0; // Flat ₹20 per F&O order

  let stt = 0;
  let exchangeTxn = 0;
  let stampDuty = 0;

  if (instrumentType === 'FUT') {
    stt = side === 'SELL' ? parseFloat((turnover * 0.0002).toFixed(2)) : 0;
    exchangeTxn = parseFloat((turnover * 0.0000173).toFixed(2));
    stampDuty = side === 'BUY' ? parseFloat((turnover * 0.00002).toFixed(2)) : 0;
  } else {
    stt = side === 'SELL' ? parseFloat((turnover * 0.001).toFixed(2)) : 0;
    exchangeTxn = parseFloat((turnover * 0.0003503).toFixed(2));
    stampDuty = side === 'BUY' ? parseFloat((turnover * 0.00003).toFixed(2)) : 0;
  }

  const sebi = parseFloat((turnover * 0.000001).toFixed(2));
  const gst = parseFloat(((brokerage + exchangeTxn + sebi) * 0.18).toFixed(2));
  const totalCharges = parseFloat((brokerage + stt + exchangeTxn + stampDuty + sebi + gst).toFixed(2));

  // Margin / capital blocked:
  // Option BUY -> full premium + charges
  // Option SELL or Futures -> SPAN + Exposure margin (~18% of notional) + charges
  let marginRequired = turnover;
  if (instrumentType === 'FUT') {
    marginRequired = parseFloat((turnover * 0.18).toFixed(2));
  } else if (side === 'SELL') {
    marginRequired = parseFloat((Math.max(turnover * 2.5, qty * price * 3.5)).toFixed(2));
  }

  const estimatedTotal = parseFloat((marginRequired + totalCharges).toFixed(2));

  return {
    qty,
    lots: numLots,
    lotSize,
    turnover,
    marginRequired,
    brokerage,
    stt,
    exchangeTxn,
    stampDuty,
    sebi,
    gst,
    totalCharges,
    estimatedTotal
  };
}

module.exports = {
  FNO_UNDERLYINGS,
  buildOptionChain,
  calculateFnoCharges,
  getFallbackSpotPrice
};
