import { STOCKS_DATABASE, MARKET_INDICES } from '../data/fallbackData.js';

export const FNO_UNDERLYINGS = [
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

const normPDF = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

const normCDF = (x) => {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + p * absX);
  const y = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
};

const calculateBS = (spot, strike, tYears, ivPercent) => {
  const sigma = Math.max(0.05, ivPercent / 100);
  const T = Math.max(1 / 365, tYears);
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(spot / strike) + (RISK_FREE_RATE + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const Nd1 = normCDF(d1), Nd2 = normCDF(d2);
  const NminusD1 = normCDF(-d1), NminusD2 = normCDF(-d2);
  const pdfD1 = normPDF(d1);
  const disc = Math.exp(-RISK_FREE_RATE * T);

  return {
    callPrice: parseFloat(Math.max(0.05, spot * Nd1 - strike * disc * Nd2).toFixed(2)),
    putPrice: parseFloat(Math.max(0.05, strike * disc * NminusD2 - spot * NminusD1).toFixed(2)),
    callDelta: parseFloat(Nd1.toFixed(3)),
    putDelta: parseFloat((Nd1 - 1).toFixed(3)),
    gamma: parseFloat((pdfD1 / (spot * sigma * sqrtT)).toFixed(5)),
    vega: parseFloat(((spot * pdfD1 * sqrtT) / 100).toFixed(2)),
    callTheta: parseFloat(((-(spot * pdfD1 * sigma) / (2 * sqrtT) - RISK_FREE_RATE * strike * disc * Nd2) / 365).toFixed(2)),
    putTheta: parseFloat(((-(spot * pdfD1 * sigma) / (2 * sqrtT) + RISK_FREE_RATE * strike * disc * NminusD2) / 365).toFixed(2))
  };
};

const deterministicNoise = (seed) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const computeDynamicStep = (spot) => {
  if (spot >= 10000) return 100;
  if (spot >= 4000) return 50;
  if (spot >= 1500) return 20;
  if (spot >= 500) return 10;
  if (spot >= 150) return 5;
  if (spot >= 40) return 2.5;
  return 1;
};

const computeDynamicLotSize = (spot) => {
  const safeSpot = Math.max(10, spot || 250);
  const raw = Math.round(600000 / safeSpot);
  const rounded = raw >= 1000
    ? Math.round(raw / 250) * 250
    : raw >= 200
      ? Math.round(raw / 50) * 50
      : Math.round(raw / 25) * 25;
  return Math.min(5000, Math.max(10, rounded || 25));
};

export const getFallbackSpot = (symbol) => {
  const upper = (symbol || '').toUpperCase().trim();
  const clean = upper.replace(/\.(NS|BO)$/, '');
  const st = STOCKS_DATABASE.find(s => s.symbol.toUpperCase() === upper || s.symbol.toUpperCase() === clean);
  if (st) return st.price;
  const idx = MARKET_INDICES.find(m => m.symbol.toUpperCase() === upper);
  if (idx) return idx.price;
  return 250;
};

export const buildFallbackOptionChain = (symbol = 'NIFTY 50', expiryLabel = '', underlyingMeta = null) => {
  const upper = (symbol || 'NIFTY 50').toUpperCase().trim();
  const preset = FNO_UNDERLYINGS.find(u => u.symbol === upper);
  const spot = (underlyingMeta && underlyingMeta.price > 0) ? underlyingMeta.price : getFallbackSpot(upper);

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
  const now = new Date();
  const expiries = [];

  if (cfg.type === 'INDEX') {
    const d = new Date(now);
    const diff = (cfg.expiryDay - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + diff);
    for (let i = 0; i < 4; i++) {
      const exp = new Date(d);
      exp.setDate(d.getDate() + i * 7);
      expiries.push({
        label: exp.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        daysToExpiry: Math.max(1, Math.ceil((exp - now) / 86400000)),
        kind: i === 3 ? 'MONTHLY' : 'WEEKLY'
      });
    }
  } else {
    for (let m = 0; m < 3; m++) {
      const last = new Date(now.getFullYear(), now.getMonth() + m + 1, 0);
      while (last.getDay() !== 4) last.setDate(last.getDate() - 1);
      if (last <= now) continue;
      expiries.push({
        label: last.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
        daysToExpiry: Math.max(1, Math.ceil((last - now) / 86400000)),
        kind: 'MONTHLY'
      });
    }
  }

  const selectedExp = expiries.find(e => e.label === expiryLabel) || expiries[0];
  const tYears = selectedExp.daysToExpiry / 365;
  const atmStrike = parseFloat((Math.round(spot / cfg.step) * cfg.step).toFixed(2));
  const chain = [];
  let totalCallOi = 0, totalPutOi = 0;

  for (let i = -10; i <= 10; i++) {
    const strike = parseFloat((atmStrike + i * cfg.step).toFixed(2));
    if (strike <= 0) continue;
    const moneyness = Math.abs(strike - spot) / spot;
    const ivCall = parseFloat((cfg.baseIv + moneyness * 42).toFixed(2));
    const ivPut = parseFloat((cfg.baseIv + moneyness * 48).toFixed(2));
    const bsCall = calculateBS(spot, strike, tYears, ivCall);
    const bsPut = calculateBS(spot, strike, tYears, ivPut);
    const roundBoost = strike % (cfg.step * 5) === 0 ? 1.85 : 1.0;
    const scale = cfg.type === 'INDEX' ? 4500000 : 850000;
    const callOi = Math.round(scale * Math.exp(-Math.pow((i - 2) / 5.5, 2)) * roundBoost * (0.75 + 0.5 * deterministicNoise(strike + 1)));
    const putOi = Math.round(scale * Math.exp(-Math.pow((i + 2) / 5.5, 2)) * roundBoost * (0.75 + 0.5 * deterministicNoise(strike + 2)));
    totalCallOi += callOi;
    totalPutOi += putOi;

    chain.push({
      strike,
      isAtm: strike === atmStrike,
      ce: {
        ltp: bsCall.callPrice, iv: ivCall, delta: bsCall.callDelta, gamma: bsCall.gamma, theta: bsCall.callTheta, vega: bsCall.vega,
        oi: callOi, chgOi: Math.round(callOi * (deterministicNoise(strike + 3) - 0.35) * 0.18),
        volume: Math.round(callOi * 0.7), inTheMoney: strike < spot
      },
      pe: {
        ltp: bsPut.putPrice, iv: ivPut, delta: bsPut.putDelta, gamma: bsPut.gamma, theta: bsPut.putTheta, vega: bsPut.vega,
        oi: putOi, chgOi: Math.round(putOi * (deterministicNoise(strike + 4) - 0.32) * 0.18),
        volume: Math.round(putOi * 0.7), inTheMoney: strike > spot
      }
    });
  }

  const futures = [0, 1, 2].map((m) => {
    const d = new Date(now.getFullYear(), now.getMonth() + m + 1, 0);
    while (d.getDay() !== 4) d.setDate(d.getDate() - 1);
    const days = Math.max(2, Math.ceil((d - now) / 86400000));
    const futPrice = parseFloat((spot * Math.exp(RISK_FREE_RATE * (days / 365))).toFixed(2));
    const basis = parseFloat((futPrice - spot).toFixed(2));
    const contractValue = parseFloat((futPrice * cfg.lotSize).toFixed(2));
    const marginRequired = parseFloat((contractValue * (cfg.type === 'INDEX' ? 0.16 : 0.22)).toFixed(2));
    return {
      contractLabel: `${cfg.symbol} ${d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()} FUT`,
      seriesTag: m === 0 ? 'NEAR MONTH' : m === 1 ? 'NEXT MONTH' : 'FAR MONTH',
      expiry: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      daysToExpiry: days,
      price: futPrice,
      basis,
      basisPct: parseFloat(((basis / spot) * 100).toFixed(2)),
      lotSize: cfg.lotSize,
      contractValue,
      marginRequired,
      oi: Math.round((cfg.type === 'INDEX' ? 12000000 : 3500000) / (m + 1))
    };
  });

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
    pcr: parseFloat((totalPutOi / Math.max(1, totalCallOi)).toFixed(2)),
    maxPain: atmStrike,
    totalCallOi,
    totalPutOi,
    expiries,
    selectedExpiry: selectedExp.label,
    daysToExpiry: selectedExp.daysToExpiry,
    chain,
    futures
  };
};

export const calculateFallbackFnoCharges = ({ instrumentType = 'OPT', side = 'BUY', lots = 1, lotSize = 75, price = 100 }) => {
  const numLots = Math.max(1, parseInt(lots, 10) || 1);
  const qty = numLots * lotSize;
  const turnover = parseFloat((qty * price).toFixed(2));
  const brokerage = 20.0;
  const stt = instrumentType === 'FUT'
    ? (side === 'SELL' ? parseFloat((turnover * 0.0002).toFixed(2)) : 0)
    : (side === 'SELL' ? parseFloat((turnover * 0.001).toFixed(2)) : 0);
  const exchangeTxn = parseFloat((turnover * (instrumentType === 'FUT' ? 0.0000173 : 0.0003503)).toFixed(2));
  const stampDuty = side === 'BUY' ? parseFloat((turnover * (instrumentType === 'FUT' ? 0.00002 : 0.00003)).toFixed(2)) : 0;
  const sebi = parseFloat((turnover * 0.000001).toFixed(2));
  const gst = parseFloat(((brokerage + exchangeTxn + sebi) * 0.18).toFixed(2));
  const totalCharges = parseFloat((brokerage + stt + exchangeTxn + stampDuty + sebi + gst).toFixed(2));

  let marginRequired = turnover;
  if (instrumentType === 'FUT') marginRequired = parseFloat((turnover * 0.18).toFixed(2));
  else if (side === 'SELL') marginRequired = parseFloat((Math.max(turnover * 2.5, qty * price * 3.5)).toFixed(2));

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
    estimatedTotal: parseFloat((marginRequired + totalCharges).toFixed(2))
  };
};
