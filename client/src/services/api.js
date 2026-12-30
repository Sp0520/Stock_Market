import {
  STOCKS_DATABASE,
  MARKET_INDICES,
  USER_PORTFOLIO,
  INDIAN_IPOS,
  MUTUAL_FUNDS,
  INDIAN_MARKET_NEWS,
  CORPORATE_ACTIONS,
  DEFAULT_SIPS
} from '../data/fallbackData.js';
import {
  FNO_UNDERLYINGS,
  buildFallbackOptionChain,
  calculateFallbackFnoCharges,
  getFallbackSpot
} from '../utils/fnoFallback.js';

const formatBseMarketCap = (mcCr) => {
  if (!mcCr || mcCr <= 0) return 'BSE Listed';
  if (mcCr >= 100000) return `₹${(mcCr / 100000).toFixed(2)} Lakh Cr`;
  return `₹${mcCr.toLocaleString('en-IN')} Cr`;
};

const CLIENT_RICH_MAP = new Map(STOCKS_DATABASE.map(s => [s.symbol.toUpperCase(), s]));
let cachedClientAllStocks = null;
let pendingClientStocksPromise = null;

// Lazy-load the 650KB+ NSE/BSE master JSON files only when backend API is unavailable
const loadClientAllStocks = async () => {
  if (cachedClientAllStocks) return cachedClientAllStocks;
  if (!pendingClientStocksPromise) {
    pendingClientStocksPromise = Promise.all([
      import('../data/nseEquityMaster.json'),
      import('../data/bseEquityMaster.json')
    ])
      .then(([nseMod, bseMod]) => {
        const NSE_EQUITY_MASTER = nseMod.default || nseMod || [];
        const BSE_EQUITY_MASTER = bseMod.default || bseMod || [];
        const list = STOCKS_DATABASE.map(s => ({ ...s, displaySymbol: s.symbol }));
        for (const item of NSE_EQUITY_MASTER) {
          if (!CLIENT_RICH_MAP.has(item.s)) {
            list.push({
              symbol: item.s,
              displaySymbol: item.s,
              name: item.n,
              exchange: 'NSE',
              sector: 'NSE Listed Equity',
              industry: item.ser === 'BE' ? 'Trade-to-Trade (BE)' : 'Mainboard Equity',
              series: item.ser || 'EQ',
              faceValue: `₹${item.fv || '10'}`,
              price: null,
              change: 0,
              changePercent: 0,
              marketCap: 'NSE Listed',
              peRatio: '—',
              isMasterEntry: true
            });
          }
        }
        for (const item of BSE_EQUITY_MASTER) {
          list.push({
            symbol: `${item.s}.BO`,
            displaySymbol: item.s,
            scripCode: item.c,
            name: item.n,
            exchange: 'BSE',
            sector: 'BSE Listed Equity',
            industry: `BSE Group ${item.g || 'B'}`,
            series: `GRP ${item.g || 'B'}`,
            faceValue: `₹${item.fv || '10'}`,
            price: null,
            change: 0,
            changePercent: 0,
            marketCap: formatBseMarketCap(item.mc),
            peRatio: '—',
            isMasterEntry: true
          });
        }
        list.sort((a, b) => (a.displaySymbol || a.symbol).localeCompare(b.displaySymbol || b.symbol) || a.exchange.localeCompare(b.exchange));
        cachedClientAllStocks = list;
        return list;
      })
      .catch(() => {
        cachedClientAllStocks = STOCKS_DATABASE.map(s => ({ ...s, displaySymbol: s.symbol }));
        return cachedClientAllStocks;
      });
  }
  return pendingClientStocksPromise;
};

import {
  getApiBaseUrl,
  getAuthHeaders as getHeaders,
  handleApiResponse as handleResponse,
  isNetworkError
} from './api/core.js';
export { getApiBaseUrl, getHeaders as getAuthHeaders, handleResponse as handleApiResponse, isNetworkError };
export * from './api/auth.js';
export * from './api/market.js';
export * from './api/orders.js';
export * from './api/fno.js';
export * from './api/wealth.js';
export * from './api/news.js';
export * from './api/alerts.js';
export * from './api/backtest.js';
export * from './api/watchlists.js';

const API_BASE_URL = getApiBaseUrl();

const syncGuestPortfolioBalance = (availableBalance) => {
  try {
    const gp = JSON.parse(localStorage.getItem('guestPortfolio') || 'null');
    if (gp?.profile) {
      gp.profile.availableBalance = availableBalance;
      localStorage.setItem('guestPortfolio', JSON.stringify(gp));
    }
  } catch {}
};

export const fetchCurrentAuthUser = async () => {
  const res = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: getHeaders()
  });
  const json = await handleResponse(res);
  return json.user || null;
};

export const sendAuthOtp = async (payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await handleResponse(res);
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
    throw new Error('Unable to reach authentication server. Please verify the server is running and try again.');
  }
};

export const loginUser = async (email, password, otp) => {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, otp })
    });
    return await handleResponse(res);
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
    throw new Error('Unable to reach authentication server. Please verify the server is running and try again.');
  }
};

export const signupUser = async (userPayload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userPayload)
    });
    return await handleResponse(res);
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }
    throw new Error('Unable to reach registration server. Please verify the server is running and try again.');
  }
};

export const fetchMarketIndices = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/indices`);
    const json = await res.json();
    if (json.data && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn('Backend unavailable, using fallback market indices.');
  }
  return MARKET_INDICES;
};

export const fetchStocksList = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/stocks`);
    const json = await handleResponse(res);
    if (json.data && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn('Backend unavailable, using fallback stocks list:', err.message);
  }
  return STOCKS_DATABASE;
};

export const fetchStocksDirectory = async ({
  letter = 'ALL',
  q = '',
  exchange = 'ALL',
  sector = 'ALL',
  performance = 'ALL',
  page = 1,
  limit = 24,
  enrich = true
} = {}) => {
  try {
    const params = new URLSearchParams({
      letter,
      q,
      exchange,
      sector,
      performance,
      page: String(page),
      limit: String(limit),
      enrich: enrich ? '1' : '0'
    });
    const res = await fetch(`${API_BASE_URL}/stocks/directory?${params.toString()}`);
    const json = await handleResponse(res);
    if (json && Array.isArray(json.data)) return json;
  } catch (err) {
    console.warn('Backend unavailable for stock directory, using local A-Z fallback:', err.message);
  }

  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const query = (q || '').toLowerCase().trim();
  const upperLetter = (letter || 'ALL').toUpperCase();
  let filtered = CLIENT_ALL_STOCKS.filter((s) => {
    const disp = s.displaySymbol || s.symbol;
    if (upperLetter !== 'ALL') {
      const ch = disp.charAt(0).toUpperCase();
      if (upperLetter === '0-9') {
        if (ch < '0' || ch > '9') return false;
      } else if (ch !== upperLetter) {
        return false;
      }
    }
    if (query) {
      const matchesQ =
        s.symbol.toLowerCase().includes(query) ||
        disp.toLowerCase().includes(query) ||
        s.name.toLowerCase().includes(query) ||
        (s.scripCode && s.scripCode.toLowerCase().includes(query)) ||
        (s.sector || '').toLowerCase().includes(query);
      if (!matchesQ) return false;
    }
    if (exchange !== 'ALL' && (s.exchange || 'NSE') !== exchange) return false;
    if (sector !== 'ALL') {
      const norm = (s.sector || '').toLowerCase();
      if (sector === 'IT' && !(norm.includes('it') || norm.includes('information technology'))) return false;
      else if (sector === 'Banking' && !(norm.includes('financial') || norm.includes('banking'))) return false;
      else if (sector === 'Pharma' && !(norm.includes('pharma') || norm.includes('health'))) return false;
      else if (sector === 'Metals' && !(norm.includes('metal') || norm.includes('mining'))) return false;
      else if (!['IT', 'Banking', 'Pharma', 'Metals'].includes(sector) && !norm.includes(sector.toLowerCase())) return false;
    }
    if (performance === 'GAINERS' && (s.price === null || s.change < 0)) return false;
    if (performance === 'LOSERS' && (s.price === null || s.change >= 0)) return false;
    return true;
  });

  if (query) {
    filtered.sort((a, b) => {
      const aSym = (a.displaySymbol || a.symbol).toLowerCase();
      const bSym = (b.displaySymbol || b.symbol).toLowerCase();
      const aScore = aSym === query ? 0 : aSym.startsWith(query) ? 1 : a.name.toLowerCase().startsWith(query) ? 2 : 3;
      const bScore = bSym === query ? 0 : bSym.startsWith(query) ? 1 : b.name.toLowerCase().startsWith(query) ? 2 : 3;
      if (aScore !== bScore) return aScore - bScore;
      return aSym.localeCompare(bSym) || (a.exchange || '').localeCompare(b.exchange || '');
    });
  } else if (upperLetter === 'ALL' && sector === 'ALL' && performance === 'ALL') {
    filtered.sort((a, b) => {
      const aRich = !a.isMasterEntry ? 0 : 1;
      const bRich = !b.isMasterEntry ? 0 : 1;
      if (aRich !== bRich) return aRich - bRich;
      const aDisp = a.displaySymbol || a.symbol;
      const bDisp = b.displaySymbol || b.symbol;
      return aDisp.localeCompare(bDisp) || (a.exchange || '').localeCompare(b.exchange || '');
    });
  }

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    success: true,
    total,
    masterTotal: CLIENT_ALL_STOCKS.length,
    page: safePage,
    limit,
    totalPages,
    data: filtered.slice(start, start + limit)
  };
};

export const searchStocks = async (query = '') => {
  const q = (query || '').trim();
  try {
    const res = await fetch(`${API_BASE_URL}/stocks/search?q=${encodeURIComponent(q)}`);
    const json = await handleResponse(res);
    if (json && Array.isArray(json.data)) return json.data;
  } catch (err) {
    console.warn('Backend unavailable for stock search, using local A-Z search:', err.message);
  }

  const lower = q.toLowerCase();
  if (!lower) return STOCKS_DATABASE.slice(0, 15);
  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const matches = CLIENT_ALL_STOCKS.filter(s => {
    const disp = (s.displaySymbol || s.symbol).toLowerCase();
    return (
      s.symbol.toLowerCase().includes(lower) ||
      disp.includes(lower) ||
      s.name.toLowerCase().includes(lower) ||
      (s.scripCode && s.scripCode.toLowerCase().includes(lower))
    );
  });
  matches.sort((a, b) => {
    const aSym = (a.displaySymbol || a.symbol).toLowerCase();
    const bSym = (b.displaySymbol || b.symbol).toLowerCase();
    const aScore = aSym === lower ? 0 : aSym.startsWith(lower) ? 1 : a.name.toLowerCase().startsWith(lower) ? 2 : 3;
    const bScore = bSym === lower ? 0 : bSym.startsWith(lower) ? 1 : b.name.toLowerCase().startsWith(lower) ? 2 : 3;
    if (aScore !== bScore) return aScore - bScore;
    return aSym.localeCompare(bSym) || (a.exchange || '').localeCompare(b.exchange || '');
  });
  return matches.slice(0, 20);
};

export const fetchStockDetails = async (symbol) => {
  const cleanSym = symbol ? symbol.toUpperCase().trim().replace(/\.NS$/, '') : 'RELIANCE';
  try {
    const res = await fetch(`${API_BASE_URL}/stocks/${encodeURIComponent(cleanSym)}`);
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {
    console.warn(`Backend unavailable for ${symbol}, using fallback stock details:`, err.message);
  }
  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const stockMatch =
    CLIENT_ALL_STOCKS.find(s => s.symbol.toUpperCase() === cleanSym) ||
    CLIENT_ALL_STOCKS.find(s => (s.displaySymbol || '').toUpperCase() === cleanSym);
  if (stockMatch) {
    if (!stockMatch.isMasterEntry) return stockMatch;
    const estPrice = 250;
    return {
      ...stockMatch,
      price: estPrice,
      open: estPrice,
      prevClose: estPrice,
      high: estPrice * 1.02,
      low: estPrice * 0.98,
      eps: '—',
      divYield: '—',
      fiftyTwoHigh: estPrice * 1.25,
      fiftyTwoLow: estPrice * 0.75,
      volume: '—'
    };
  }

  const indexMatch = MARKET_INDICES.find(m => m.symbol.toUpperCase() === cleanSym);
  if (indexMatch) {
    return {
      ...indexMatch,
      isIndex: true,
      sector: indexMatch.symbol === 'USD/INR' ? 'Currency Pair' : 'Market Index',
      industry: indexMatch.symbol === 'USD/INR' ? 'Forex / Spot Rate' : 'Benchmark & Market Indicator',
      marketCap: 'Index Benchmark',
      peRatio: '—',
      eps: '—',
      divYield: '—',
      prevClose: parseFloat((indexMatch.price - indexMatch.change).toFixed(2)),
      open: indexMatch.price,
      fiftyTwoHigh: parseFloat((indexMatch.price * 1.12).toFixed(2)),
      fiftyTwoLow: parseFloat((indexMatch.price * 0.88).toFixed(2))
    };
  }

  return STOCKS_DATABASE[0];
};

export const fetchStockChart = async (symbol, timeframe = '1D') => {
  const cleanSym = symbol ? symbol.toUpperCase().trim() : 'RELIANCE';
  try {
    const res = await fetch(`${API_BASE_URL}/stocks/${encodeURIComponent(cleanSym)}/chart?timeframe=${encodeURIComponent(timeframe)}`);
    const json = await handleResponse(res);
    if (Array.isArray(json.data) && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn(`Backend unavailable for chart ${symbol}, using synthetic chart data.`);
  }
  
  // Synthetic OHLC candle fallback
  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const asset =
    STOCKS_DATABASE.find(s => s.symbol.toUpperCase() === cleanSym) ||
    MARKET_INDICES.find(m => m.symbol.toUpperCase() === cleanSym) ||
    CLIENT_ALL_STOCKS.find(s => s.symbol.toUpperCase() === cleanSym) ||
    STOCKS_DATABASE[0];
  const basePrice = asset && asset.price ? asset.price : 250;
  const candles = [];
  const count = timeframe === '1D' ? 40 : 30;
  let curr = basePrice * 0.97;
  const now = Date.now();
  for (let i = count; i >= 0; i--) {
    const open = curr;
    const change = (Math.random() - 0.48) * (basePrice * 0.012);
    const close = Math.max(0.01, open + change);
    const high = Math.max(open, close) + Math.random() * (basePrice * 0.004);
    const low = Math.max(0.01, Math.min(open, close) - Math.random() * (basePrice * 0.004));
    candles.push({
      time: new Date(now - i * 15 * 60 * 1000).toISOString(),
      open: parseFloat(open.toFixed(2)),
      high: parseFloat(high.toFixed(2)),
      low: parseFloat(low.toFixed(2)),
      close: parseFloat(close.toFixed(2)),
      volume: Math.floor(5000 + Math.random() * 20000)
    });
    curr = close;
  }
  return candles;
};

export const fetchPortfolio = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/portfolio`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.portfolio) return json.portfolio;
  } catch (err) {
    console.warn('Backend unavailable, using fallback portfolio:', err.message);
  }
  return USER_PORTFOLIO;
};

export const placeOrder = async (symbol, type, orderCategory, qty, price) => {
  const numQty = parseInt(qty, 10);
  const numPrice = parseFloat(price);
  try {
    const res = await fetch(`${API_BASE_URL}/orders/place`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ symbol, type, orderCategory, qty: numQty, price: numPrice })
    });
    const json = await handleResponse(res);
    return json;
  } catch (err) {
    if (!isNetworkError(err)) {
      throw err;
    }

    console.warn("Backend unreachable, executing offline paper order:", err.message);
    const est = await estimateCharges(type, numQty, numPrice);
    const simulatedOrder = {
      id: `ORD_${Date.now()}`,
      time: new Date().toISOString(),
      symbol,
      type,
      orderCategory,
      qty: numQty,
      price: numPrice,
      charges: est.totalCharges || 0,
      status: 'EXECUTED',
      createdAt: new Date().toISOString()
    };
    const stored = JSON.parse(localStorage.getItem('myOrders') || '[]');
    stored.unshift(simulatedOrder);
    localStorage.setItem('myOrders', JSON.stringify(stored));
    return {
      success: true,
      offlineSimulated: true,
      message: `Paper Order Executed (Offline Mode): ${type} ${numQty} shares of ${symbol} at ₹${numPrice.toFixed(2)}.`,
      order: simulatedOrder
    };
  }
};

export const estimateCharges = async (type, qty, price) => {
  try {
    const res = await fetch(`${API_BASE_URL}/orders/estimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, qty, price })
    });
    const json = await handleResponse(res);
    if (json.charges) return json.charges;
  } catch (err) {}
  
  const numQty = parseInt(qty, 10) || 1;
  const numPrice = parseFloat(price) || 100;
  const turnover = numQty * numPrice;
  const brokerage = Math.min(20, turnover * 0.0003);
  const stt = turnover * 0.001;
  const exchangeCharges = turnover * 0.0000325;
  const gst = (brokerage + exchangeCharges) * 0.18;
  const sebiCharges = turnover * 0.000001;
  const stampDuty = type === 'BUY' ? turnover * 0.00015 : 0;
  const total = brokerage + stt + exchangeCharges + gst + sebiCharges + stampDuty;
  return {
    turnover: parseFloat(turnover.toFixed(2)),
    brokerage: parseFloat(brokerage.toFixed(2)),
    stt: parseFloat(stt.toFixed(2)),
    exchangeCharges: parseFloat(exchangeCharges.toFixed(2)),
    gst: parseFloat(gst.toFixed(2)),
    sebiCharges: parseFloat(sebiCharges.toFixed(2)),
    stampDuty: parseFloat(stampDuty.toFixed(2)),
    totalCharges: parseFloat(total.toFixed(2)),
    estimatedTotalAmount: parseFloat((type === 'BUY' ? turnover + total : turnover - total).toFixed(2)),
    breakeven: parseFloat((total / numQty).toFixed(2))
  };
};

export const fetchWatchlist = async () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('authToken') : null;
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/watchlist`, {
        headers: getHeaders()
      });
      const json = await handleResponse(res);
      if (json.data) return json.data;
    } catch (err) {
      console.warn('Backend unavailable, using fallback watchlist:', err.message);
    }
  }
  const saved = localStorage.getItem('myWatchlist');
  if (saved) {
    try { return JSON.parse(saved); } catch(e) {}
  }
  return STOCKS_DATABASE.slice(0, 5);
};

export const addToWatchlist = async (symbol) => {
  try {
    const res = await fetch(`${API_BASE_URL}/watchlist`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ symbol })
    });
    return await handleResponse(res);
  } catch (err) {
    console.warn("Simulating add to watchlist:", symbol);
    const saved = JSON.parse(localStorage.getItem('myWatchlist') || '[]');
    const stock = STOCKS_DATABASE.find(s => s.symbol === symbol);
    if (stock && !saved.some(s => s.symbol === symbol)) {
      saved.push(stock);
      localStorage.setItem('myWatchlist', JSON.stringify(saved));
    }
    return { success: true, message: `${symbol} added to watchlist.` };
  }
};

export const removeFromWatchlist = async (symbol) => {
  try {
    const res = await fetch(`${API_BASE_URL}/watchlist/${symbol}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    return await handleResponse(res);
  } catch (err) {
    const saved = JSON.parse(localStorage.getItem('myWatchlist') || '[]');
    const filtered = saved.filter(s => s.symbol !== symbol);
    localStorage.setItem('myWatchlist', JSON.stringify(filtered));
    return { success: true, message: `${symbol} removed from watchlist.` };
  }
};

export const addFunds = async (amount, method) => {
  try {
    const res = await fetch(`${API_BASE_URL}/funds/deposit`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ amount, method })
    });
    return await handleResponse(res);
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    console.warn("Backend unavailable, simulating fund deposit:", err.message);
    return {
      success: true,
      message: `₹${amount} added successfully to your wallet via ${method || 'UPI'}.`,
      depositAmount: parseFloat(amount)
    };
  }
};

export const withdrawFunds = async (amount) => {
  try {
    const res = await fetch(`${API_BASE_URL}/funds/withdraw`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ amount })
    });
    return await handleResponse(res);
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    return {
      success: true,
      message: `Withdrawal request for ₹${amount} initiated to registered bank account.`
    };
  }
};

// ==========================================
// 1. IPO APIS WITH RESILIENT FALLBACKS
// ==========================================
const IPO_MONTH_MAP = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

const resolveFallbackIpoStatus = (ipo) => {
  if (!ipo) return 'UPCOMING';
  if (ipo.manualStatusOverride && ipo.status) return String(ipo.status).toUpperCase();
  const parse = (str) => {
    if (!str || typeof str !== 'string') return null;
    const parts = str.trim().split(/\s+/);
    if (parts.length !== 3) return null;
    const d = parseInt(parts[0], 10);
    const m = IPO_MONTH_MAP[parts[1].slice(0, 3).toLowerCase()];
    const y = parseInt(parts[2], 10);
    if (isNaN(d) || m === undefined || isNaN(y)) return null;
    return Date.UTC(y, m, d);
  };
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const todayMs = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate());
  const openMs = parse(ipo.openDate);
  const closeMs = parse(ipo.closeDate);
  const listingMs = parse(ipo.listingDate);
  if (openMs !== null && closeMs !== null) {
    if (todayMs < openMs) return 'UPCOMING';
    if (todayMs <= closeMs) return 'OPEN';
    const hasListingPrice = ipo.listingPrice !== undefined && ipo.listingPrice !== null && !isNaN(Number(ipo.listingPrice));
    if (hasListingPrice || (listingMs !== null && todayMs > listingMs && ipo.status === 'LISTED')) {
      return 'LISTED';
    }
    return 'CLOSED';
  }
  return String(ipo.status || 'UPCOMING').toUpperCase();
};

const enrichFallbackIpo = (ipo) => {
  const status = resolveFallbackIpoStatus(ipo);
  const listingGainPercent = (status === 'LISTED' && ipo.listingPrice && ipo.maxPrice)
    ? parseFloat((((ipo.listingPrice - ipo.maxPrice) / ipo.maxPrice) * 100).toFixed(2))
    : null;
  return { ...ipo, status, listingGainPercent };
};

export const fetchIpos = async (status = 'ALL', search = '') => {
  try {
    let url = `${API_BASE_URL}/ipos?status=${encodeURIComponent(status)}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    const res = await fetch(url);
    const json = await handleResponse(res);
    if (json.data && json.data.length > 0) {
      return json.data;
    }
  } catch (err) {
    console.warn('Backend IPO endpoint unavailable, using resilient fallback IPOs:', err.message);
  }

  // Resilient fallback dataset
  let list = INDIAN_IPOS.map(enrichFallbackIpo);
  if (status && status !== 'ALL') {
    list = list.filter(i => i.status.toUpperCase() === status.toUpperCase());
  }
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(i =>
      i.company.toLowerCase().includes(q) ||
      i.symbol.toLowerCase().includes(q) ||
      (i.ipoName && i.ipoName.toLowerCase().includes(q))
    );
  }
  return list;
};

export const fetchIpoDetails = async (id) => {
  try {
    const res = await fetch(`${API_BASE_URL}/ipos/${id}`);
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {
    console.warn(`Backend IPO details unavailable for ${id}, using fallback:`, err.message);
  }
  return enrichFallbackIpo(INDIAN_IPOS.find(i => i.id === id) || INDIAN_IPOS[0]);
};

export const applyIpo = async (payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/ipos/apply`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return await handleResponse(res);
  } catch (err) {
    console.warn("Backend IPO application unavailable, simulating ASBA application:", err.message);
    const ipo = INDIAN_IPOS.find(i => i.id === payload.ipoId) || INDIAN_IPOS[0];
    const appRecord = {
      id: Date.now(),
      applicationNo: `IPO-APP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
      ipoId: ipo.id,
      company: ipo.company,
      symbol: ipo.symbol,
      investorCategory: payload.investorCategory || 'RETAIL',
      lots: payload.lots || 1,
      shares: (payload.lots || 1) * ipo.lotSize,
      bidPrice: ipo.maxPrice,
      totalAmount: (payload.lots || 1) * ipo.lotSize * ipo.maxPrice,
      upiId: payload.upiId,
      status: 'APPLIED',
      appliedAt: new Date().toISOString()
    };
    const stored = JSON.parse(localStorage.getItem('myIpoApplications') || '[]');
    stored.unshift(appRecord);
    localStorage.setItem('myIpoApplications', JSON.stringify(stored));

    return {
      success: true,
      message: `Simulated ASBA application submitted successfully for ${ipo.company}! Mandate blocked on UPI: ${payload.upiId}`,
      application: appRecord
    };
  }
};

export const fetchMyIpoApplications = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/ipos/my-applications`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {
    console.warn('Backend unavailable, loading local IPO applications:', err.message);
  }
  const localApps = localStorage.getItem('myIpoApplications');
  if (localApps) {
    try { return JSON.parse(localApps); } catch (e) {}
  }
  // Return default mock IPO application
  return [
    {
      id: 1,
      applicationNo: "IPO-APP-2026-1001",
      ipoId: "ipo-1",
      company: "Swiggy Limited",
      investorCategory: "RETAIL",
      lots: 1,
      shares: 38,
      bidPrice: 390.00,
      totalAmount: 14820.00,
      upiId: "rahul@okaxis",
      status: "ALLOTTED",
      appliedAt: "2024-11-07T10:30:00.000Z"
    }
  ];
};

export const checkIpoAllotment = async (pan, ipoId) => {
  try {
    const res = await fetch(`${API_BASE_URL}/ipos/allotment-check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pan, ipoId })
    });
    return await handleResponse(res);
  } catch (err) {
    const ipo = INDIAN_IPOS.find(i => i.id === ipoId) || INDIAN_IPOS[0];
    const allocated = pan && pan.endsWith('7');
    return {
      success: true,
      company: ipo.company,
      pan: pan || 'ABCDE1234F',
      status: allocated ? 'ALLOTTED' : 'NOT_ALLOTTED',
      sharesAllotted: allocated ? ipo.lotSize : 0,
      refundAmount: allocated ? "₹0.00" : `₹${ipo.minInvestment.toLocaleString('en-IN')}`,
      message: allocated 
        ? `Congratulations! 1 Lot (${ipo.lotSize} shares) of ${ipo.company} allotted to PAN ${pan}.`
        : `No shares were allotted to PAN ${pan} for ${ipo.company}. ASBA mandate unblocked/refunded.`
    };
  }
};

// ==========================================
// 2. MUTUAL FUNDS APIS WITH RESILIENT FALLBACKS
// ==========================================
export const fetchMutualFunds = async (category = 'ALL', search = '', sortBy = 'returns3y') => {
  try {
    let url = `${API_BASE_URL}/mutual-funds?category=${encodeURIComponent(category)}`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (sortBy) url += `&sortBy=${encodeURIComponent(sortBy)}`;
    const res = await fetch(url);
    const json = await handleResponse(res);
    if (json.data && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn('Backend mutual funds unavailable, using resilient fallback data:', err.message);
  }

  // Resilient fallback dataset
  let list = [...MUTUAL_FUNDS];
  if (category && category !== 'ALL') {
    list = list.filter(f => f.category.toLowerCase().includes(category.toLowerCase()));
  }
  if (search) {
    const q = search.toLowerCase();
    list = list.filter(f => f.name.toLowerCase().includes(q) || f.fundManager.toLowerCase().includes(q));
  }
  if (sortBy === 'returns1y') list.sort((a, b) => b.returns1y - a.returns1y);
  else if (sortBy === 'returns3y') list.sort((a, b) => b.returns3y - a.returns3y);
  else if (sortBy === 'returns5y') list.sort((a, b) => b.returns5y - a.returns5y);
  else if (sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);

  return list;
};

export const fetchMutualFundDetails = async (id) => {
  try {
    const res = await fetch(`${API_BASE_URL}/mutual-funds/${id}`);
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {
    console.warn(`Backend mutual fund details unavailable for ${id}, using fallback:`, err.message);
  }
  return MUTUAL_FUNDS.find(f => f.id === id) || MUTUAL_FUNDS[0];
};

export const investMutualFund = async (payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/mutual-funds/invest`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return await handleResponse(res);
  } catch (err) {
    console.warn("Simulating mutual fund lumpsum investment:", err.message);
    const fund = MUTUAL_FUNDS.find(f => f.id === payload.fundId) || MUTUAL_FUNDS[0];
    const amount = parseFloat(payload.amount);
    const units = parseFloat((amount / fund.nav).toFixed(4));
    return {
      success: true,
      message: `Lumpsum investment of ₹${amount.toLocaleString('en-IN')} confirmed in ${fund.name}! Units: ${units}`,
      units,
      nav: fund.nav
    };
  }
};

// ==========================================
// 3. SIP APIS WITH RESILIENT FALLBACKS
// ==========================================
export const fetchSipPlans = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/sip`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.data && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn('Backend SIP unavailable, using resilient fallback plans:', err.message);
  }

  const localSips = localStorage.getItem('mySipPlans');
  if (localSips) {
    try { return JSON.parse(localSips); } catch (e) {}
  }
  return DEFAULT_SIPS;
};

export const createSipPlan = async (payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/sip/create`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return await handleResponse(res);
  } catch (err) {
    console.warn("Backend SIP creation unavailable, simulating local SIP plan:", err.message);
    const fund = MUTUAL_FUNDS.find(f => f.id === payload.fundId) || MUTUAL_FUNDS[0];
    const amount = parseFloat(payload.installmentAmount);
    const existing = JSON.parse(localStorage.getItem('mySipPlans') || JSON.stringify(DEFAULT_SIPS));
    const newPlan = {
      id: existing.length + 1,
      sipCode: `SIP-${fund.id.toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      fundId: fund.id,
      fundName: fund.name,
      frequency: payload.frequency || 'MONTHLY',
      installmentAmount: amount,
      sipDay: parseInt(payload.sipDay, 10) || 10,
      durationMonths: parseInt(payload.durationMonths, 10) || 36,
      expectedReturn: parseFloat(payload.expectedReturn) || 12.00,
      status: 'ACTIVE',
      installmentsPaid: 1,
      totalInvested: amount,
      unitsAllocated: parseFloat((amount / fund.nav).toFixed(4)),
      currentNav: fund.nav,
      currentValue: amount,
      nextInstallmentDate: `2026-11-${String(payload.sipDay || 10).padStart(2, '0')}`,
      startDate: new Date().toISOString().split('T')[0]
    };
    existing.unshift(newPlan);
    localStorage.setItem('mySipPlans', JSON.stringify(existing));
    return {
      success: true,
      message: `SIP successfully registered! Next auto-debit scheduled on ${newPlan.nextInstallmentDate}`,
      sipPlan: newPlan
    };
  }
};

export const updateSipStatus = async (id, status) => {
  try {
    const res = await fetch(`${API_BASE_URL}/sip/${id}/status`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({ status })
    });
    return await handleResponse(res);
  } catch (err) {
    const existing = JSON.parse(localStorage.getItem('mySipPlans') || JSON.stringify(DEFAULT_SIPS));
    const plan = existing.find(p => p.id === id);
    if (plan) plan.status = status;
    localStorage.setItem('mySipPlans', JSON.stringify(existing));
    return { success: true, message: `SIP has been ${status.toLowerCase()} successfully`, plan };
  }
};

export const modifySipPlan = async (id, payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/sip/${id}/modify`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    return await handleResponse(res);
  } catch (err) {
    const existing = JSON.parse(localStorage.getItem('mySipPlans') || JSON.stringify(DEFAULT_SIPS));
    const plan = existing.find(p => p.id === id);
    if (plan) {
      if (payload.installmentAmount) plan.installmentAmount = parseFloat(payload.installmentAmount);
      if (payload.sipDay) plan.sipDay = parseInt(payload.sipDay, 10);
    }
    localStorage.setItem('mySipPlans', JSON.stringify(existing));
    return { success: true, message: "SIP modified successfully", plan };
  }
};

export const fetchSipTransactions = async (id) => {
  try {
    const res = await fetch(`${API_BASE_URL}/sip/${id}/transactions`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {}
  
  const existing = JSON.parse(localStorage.getItem('mySipPlans') || JSON.stringify(DEFAULT_SIPS));
  const plan = existing.find(p => p.id === id) || existing[0];
  const txns = [];
  const paid = plan ? plan.installmentsPaid : 4;
  const amount = plan ? plan.installmentAmount : 5000;
  for (let i = 1; i <= paid; i++) {
    txns.push({
      installmentNo: i,
      amount,
      date: new Date(Date.now() - (paid - i) * 30 * 86400000).toISOString().split('T')[0],
      status: 'EXECUTED',
      unitsAllotted: (amount / 85.0).toFixed(4)
    });
  }
  return txns;
};

// ==========================================
// 4. UNIFIED PORTFOLIO & NEWS APIS
// ==========================================
export const fetchUnifiedPortfolio = async () => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/portfolio/unified`, {
        headers: getHeaders()
      });
      const json = await handleResponse(res);
      if (json.portfolio) return json.portfolio;
    } catch (err) {
      console.warn('Backend unified portfolio unavailable, using fallback:', err.message);
    }
  } else {
    try {
      const storedGuest = localStorage.getItem('guestPortfolio');
      if (storedGuest) {
        const guest = JSON.parse(storedGuest);
        const holdings = (guest.holdings || []).map((h) => ({
          symbol: h.symbol,
          qty: h.qty,
          avgPrice: h.avgPrice,
          currentPrice: h.currentPrice || h.avgPrice,
          invested: h.qty * h.avgPrice,
          currentValue: h.currentValue || h.qty * h.avgPrice,
          pnl: h.pnl || 0,
          pnlPercent: h.pnlPercent || 0,
          dayChange: 0
        }));
        const invested = holdings.reduce((s, h) => s + h.invested, 0);
        const current = holdings.reduce((s, h) => s + h.currentValue, 0);
        const cash = guest.profile?.availableBalance ?? USER_PORTFOLIO.profile.availableBalance;
        return {
          ...USER_PORTFOLIO,
          profile: {
            ...USER_PORTFOLIO.profile,
            name: guest.profile?.name || 'Guest Trader (Paper)',
            availableBalance: cash,
            totalInvestment: parseFloat(invested.toFixed(2)),
            currentAssetsValue: parseFloat(current.toFixed(2)),
            totalNetWorth: parseFloat((cash + current).toFixed(2)),
            overallProfit: parseFloat((current - invested).toFixed(2)),
            overallProfitPercent: invested > 0 ? parseFloat((((current - invested) / invested) * 100).toFixed(2)) : 0
          },
          stockMetrics: {
            invested: parseFloat(invested.toFixed(2)),
            current: parseFloat(current.toFixed(2)),
            pnl: parseFloat((current - invested).toFixed(2)),
            holdings
          }
        };
      }
    } catch {}
  }
  return USER_PORTFOLIO;
};

export const fetchNews = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/news`);
    const json = await handleResponse(res);
    if (json && (Array.isArray(json.news) || Array.isArray(json.data))) {
      return {
        news: Array.isArray(json.news) ? json.news : json.data,
        corporateActions: Array.isArray(json.corporateActions) ? json.corporateActions : CORPORATE_ACTIONS
      };
    }
  } catch (err) {
    console.warn('Backend news unavailable, using fallback:', err.message);
  }
  return { news: INDIAN_MARKET_NEWS, corporateActions: CORPORATE_ACTIONS };
};

export const fetchLiveNews = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/news/live`);
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {
    console.warn('Backend live news unavailable, using fallback:', err.message);
  }
  return INDIAN_MARKET_NEWS;
};

export const fetchAiInsights = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/ai/insights`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.recommendations) return json;
  } catch (err) {}
  
  return {
    success: true,
    marketSentiment: { bias: "BULLISH", score: 78, rationale: "FII net inflows positive; strong domestic mutual fund SIP run-rate exceeding ₹25,000 Cr/month." },
    portfolioHealth: { score: 86, grade: "A", riskProfile: "BALANCED_GROWTH", diversification: "OPTIMAL" },
    recommendations: [
      { symbol: "HAL", name: "Hindustan Aeronautics Ltd", action: "STRONG BUY", targetPrice: "₹5,250.00", timeframe: "6 - 12 Months", confidence: "94%", rationale: "Strong defense order book pipeline of ₹94,000 Cr and export contracts." },
      { symbol: "ZOMATO", name: "Eternal Ltd (Zomato)", action: "BUY", targetPrice: "₹320.00", timeframe: "3 - 6 Months", confidence: "88%", rationale: "Blinkit quick commerce EBITDA expansion outperforming estimates." },
      { symbol: "INFY", name: "Infosys Limited", action: "ACCUMULATE", targetPrice: "₹2,100.00", timeframe: "6 Months", confidence: "85%", rationale: "GenAI contract wins expanding; recovery in US BFSI spending." }
    ]
  };
};

export const checkTradeRisk = async (order) => {
  const res = await fetch(`${API_BASE_URL}/ai/trade-check`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(order)
  });
  return handleResponse(res);
};

export const askAiCopilot = async ({ question, language = 'en' }) => {
  const res = await fetch(`${API_BASE_URL}/ai/copilot`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ question, language })
  });
  return handleResponse(res);
};

export const runNaturalLanguageStrategy = async (prompt) => {
  const res = await fetch(`${API_BASE_URL}/ai/strategy-parse`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ prompt })
  });
  return handleResponse(res);
};

export const fetchAiNewsDigest = async ({ symbol = 'NIFTY', forceRefresh = false } = {}) => {
  const res = await fetch(`${API_BASE_URL}/ai/news-digest`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ symbol, forceRefresh })
  });
  return handleResponse(res);
};

export const fetchPaperBots = async () => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot`, { headers: getHeaders() });
  return handleResponse(res);
};

export const startPaperBot = async (config) => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot/start`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(config)
  });
  return handleResponse(res);
};

export const stepPaperBot = async (botId, price = null) => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot/${encodeURIComponent(botId)}/step`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(price !== null ? { price } : {})
  });
  return handleResponse(res);
};

export const stopPaperBot = async (botId) => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot/${encodeURIComponent(botId)}/stop`, {
    method: 'POST',
    headers: getHeaders()
  });
  return handleResponse(res);
};

export const resumePaperBot = async (botId, { resetKillSwitch = false } = {}) => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot/${encodeURIComponent(botId)}/resume`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ resetKillSwitch })
  });
  return handleResponse(res);
};

export const deletePaperBot = async (botId) => {
  const res = await fetch(`${API_BASE_URL}/ai/paper-bot/${encodeURIComponent(botId)}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return handleResponse(res);
};

export const fetchStrategyLeaderboard = async ({ symbol = 'RELIANCE', days = 180, capital = 100000 } = {}) => {
  const res = await fetch(
    `${API_BASE_URL}/ai/paper-bot/leaderboard?symbol=${encodeURIComponent(symbol)}&days=${days}&capital=${capital}`,
    { headers: getHeaders() }
  );
  return handleResponse(res);
};

export const fetchTransactions = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/transactions`, {
      headers: getHeaders()
    });
    const json = await handleResponse(res);
    if (json.data) return json.data;
  } catch (err) {}
  return [];
};

// Admin endpoints
export const fetchAdminStats = async () => {
  const res = await fetch(`${API_BASE_URL}/admin/stats`, {
    headers: getHeaders()
  });
  const json = await handleResponse(res);
  return json.stats;
};

export const fetchAdminUsers = async () => {
  const res = await fetch(`${API_BASE_URL}/admin/users`, {
    headers: getHeaders()
  });
  const json = await handleResponse(res);
  return json.data || [];
};

export const updateUserBalance = async (userId, amount) => {
  const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/balance`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({ amount })
  });
  return await handleResponse(res);
};

export const createAdminIpo = async (ipoData) => {
  const res = await fetch(`${API_BASE_URL}/admin/ipos`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(ipoData)
  });
  return await handleResponse(res);
};

export const updateAdminIpo = async (ipoId, ipoData) => {
  const res = await fetch(`${API_BASE_URL}/admin/ipos/${ipoId}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify(ipoData)
  });
  return await handleResponse(res);
};

export const deleteAdminIpo = async (ipoId) => {
  const res = await fetch(`${API_BASE_URL}/admin/ipos/${ipoId}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return await handleResponse(res);
};

export const fetchAdminIpoApplications = async () => {
  const res = await fetch(`${API_BASE_URL}/admin/ipo-applications`, {
    headers: getHeaders()
  });
  const json = await handleResponse(res);
  return json.data || [];
};

export const updateAdminIpoApplicationStatus = async (applicationNo, status) => {
  const res = await fetch(`${API_BASE_URL}/admin/ipo-applications/${encodeURIComponent(applicationNo)}`, {
    method: 'PUT',
    headers: getHeaders(),
    body: JSON.stringify({ status })
  });
  return await handleResponse(res);
};

export const fetchAdminOrders = async () => {
  const res = await fetch(`${API_BASE_URL}/admin/orders`, {
    headers: getHeaders()
  });
  const json = await handleResponse(res);
  return json.data || [];
};

export const fetchAnnouncements = async () => {
  const res = await fetch(`${API_BASE_URL}/announcements`);
  const json = await handleResponse(res);
  return json.data || [];
};

export const createAnnouncement = async (annData) => {
  const res = await fetch(`${API_BASE_URL}/admin/announcements`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(annData)
  });
  return await handleResponse(res);
};

export const deleteAnnouncement = async (id) => {
  const res = await fetch(`${API_BASE_URL}/admin/announcements/${id}`, {
    method: 'DELETE',
    headers: getHeaders()
  });
  return await handleResponse(res);
};

export const fetchAdminHealthCheck = async () => {
  const res = await fetch(`${API_BASE_URL}/admin/health-check`, {
    headers: getHeaders()
  });
  return await handleResponse(res);
};

export const resetAdminPersonalSandbox = async (initialBalance) => {
  const res = await fetch(`${API_BASE_URL}/admin/personal/reset`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(initialBalance !== undefined ? { initialBalance } : {})
  });
  return await handleResponse(res);
};

// === FUTURES & OPTIONS (F&O) ===
export const fetchFnoUnderlyings = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/fno/underlyings`);
    const json = await handleResponse(res);
    if (json && Array.isArray(json.data) && json.data.length > 0) return json.data;
  } catch (err) {
    console.warn('Backend unavailable for F&O underlyings, using local fallback.');
  }
  return FNO_UNDERLYINGS.map(u => ({
    ...u,
    spotPrice: getFallbackSpot(u.symbol),
    change: 0,
    changePercent: 0
  }));
};

export const fetchFnoChain = async (symbol = 'NIFTY 50', expiry = '') => {
  try {
    const params = new URLSearchParams({ symbol, expiry });
    const res = await fetch(`${API_BASE_URL}/fno/chain?${params.toString()}`);
    const json = await handleResponse(res);
    if (json && json.data) return json.data;
  } catch (err) {
    console.warn(`Backend unavailable for F&O chain ${symbol}, using Black-Scholes fallback.`);
  }
  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const upper = (symbol || 'NIFTY 50').toUpperCase().trim();
  const meta = CLIENT_ALL_STOCKS.find(s => s.symbol.toUpperCase() === upper || (s.displaySymbol || '').toUpperCase() === upper) || null;
  return buildFallbackOptionChain(symbol, expiry, meta);
};

export const estimateFnoOrder = async (payload) => {
  try {
    const res = await fetch(`${API_BASE_URL}/fno/estimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await handleResponse(res);
    if (json && json.data) return json.data;
  } catch (err) {
    // fallback calculation
  }
  return calculateFallbackFnoCharges(payload);
};

export const fetchFnoPositions = async () => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/fno/positions`, {
        headers: getHeaders()
      });
      const json = await handleResponse(res);
      if (json && json.success) return json;
    } catch (err) {
      console.warn('Backend unavailable for F&O positions, checking local sandbox.');
    }
  }

  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const stored = JSON.parse(localStorage.getItem('guestFnoState') || '{"positions":[],"orders":[],"availableBalance":125000}');
  const updatedPositions = (stored.positions || []).map(pos => {
    const upper = (pos.underlying || '').toUpperCase().trim();
    const meta = CLIENT_ALL_STOCKS.find(s => s.symbol.toUpperCase() === upper || (s.displaySymbol || '').toUpperCase() === upper) || null;
    const chain = buildFallbackOptionChain(pos.underlying, pos.expiry, meta);
    let currentLtp = pos.avgPrice;
    if (pos.instrumentType === 'FUT') {
      const fut = chain.futures.find(f => f.expiry === pos.expiry) || chain.futures[0];
      if (fut) currentLtp = fut.price;
    } else {
      const row = chain.chain.find(r => r.strike === pos.strike);
      if (row) currentLtp = pos.optionType === 'CE' ? row.ce.ltp : row.pe.ltp;
    }
    const qty = pos.lots * pos.lotSize;
    const pnl = pos.side === 'BUY' ? (currentLtp - pos.avgPrice) * qty : (pos.avgPrice - currentLtp) * qty;
    return { ...pos, currentLtp: parseFloat(currentLtp.toFixed(2)), pnl: parseFloat(pnl.toFixed(2)) };
  });

  return {
    success: true,
    availableBalance: stored.availableBalance ?? 125000,
    positions: updatedPositions,
    orders: stored.orders || []
  };
};

export const placeFnoOrder = async (payload) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/fno/order`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload)
      });
      return await handleResponse(res);
    } catch (err) {
      // Only fall back to local simulation if network/server unreachable, not validation errors
      if (err.message && (err.message.includes('Insufficient') || err.message.includes('Missing'))) {
        throw err;
      }
      console.warn('Backend unavailable for F&O order, simulating locally:', err.message);
    }
  }

  // Local / Guest sandbox F&O execution
  const CLIENT_ALL_STOCKS = await loadClientAllStocks();
  const stored = JSON.parse(localStorage.getItem('guestFnoState') || '{"positions":[],"orders":[],"availableBalance":125000}');
  const {
    underlying,
    instrumentType = 'OPT',
    optionType = 'CE',
    strike = 0,
    expiry,
    side = 'BUY',
    lots = 1,
    lotSize = 75,
    price
  } = payload;

  const numLots = Math.max(1, parseInt(lots, 10));
  const numLotSize = Math.max(1, parseInt(lotSize, 10));
  const execPrice = Math.max(0.05, parseFloat(price));
  const upperUnderlying = underlying.toUpperCase().trim();
  const numStrike = instrumentType === 'FUT' ? 0 : parseFloat(strike);
  const contractKey = instrumentType === 'FUT'
    ? `${upperUnderlying}|FUT|${expiry}`
    : `${upperUnderlying}|${optionType}|${numStrike}|${expiry}`;
  const contractLabel = instrumentType === 'FUT'
    ? `${upperUnderlying} FUT (${expiry})`
    : `${upperUnderlying} ${numStrike} ${optionType} (${expiry})`;

  const charges = calculateFallbackFnoCharges({ instrumentType, side, lots: numLots, lotSize: numLotSize, price: execPrice });
  const oppositeSide = side === 'BUY' ? 'SELL' : 'BUY';
  const oppIdx = stored.positions.findIndex(p => p.contractKey === contractKey && p.side === oppositeSide);

  if (oppIdx >= 0) {
    const existing = stored.positions[oppIdx];
    const closeLots = Math.min(existing.lots, numLots);
    const closedQty = closeLots * numLotSize;
    const realizedPnl = existing.side === 'BUY'
      ? (execPrice - existing.avgPrice) * closedQty
      : (existing.avgPrice - execPrice) * closedQty;
    const releasedMargin = (existing.marginBlocked / existing.lots) * closeLots;
    stored.availableBalance = parseFloat((stored.availableBalance + releasedMargin + realizedPnl - charges.totalCharges).toFixed(2));
    existing.lots -= closeLots;
    existing.marginBlocked = parseFloat((existing.marginBlocked - releasedMargin).toFixed(2));
    if (existing.lots <= 0) stored.positions.splice(oppIdx, 1);

    const orderRecord = {
      id: `FNO_${Date.now()}`,
      time: new Date().toISOString(),
      contractLabel,
      underlying: upperUnderlying,
      instrumentType,
      optionType: instrumentType === 'OPT' ? optionType : 'FUT',
      strike: numStrike,
      expiry,
      side,
      lots: closeLots,
      lotSize: numLotSize,
      qty: closedQty,
      price: execPrice,
      charges: charges.totalCharges,
      realizedPnl: parseFloat(realizedPnl.toFixed(2)),
      status: 'EXECUTED'
    };
    stored.orders.unshift(orderRecord);
    localStorage.setItem('guestFnoState', JSON.stringify(stored));
    return {
      success: true,
      message: `Squared off ${closeLots} lot(s) of ${contractLabel}. Realized P&L: ₹${realizedPnl.toFixed(2)}`,
      updatedBalance: stored.availableBalance,
      order: orderRecord
    };
  }

  if (stored.availableBalance < charges.estimatedTotal) {
    throw new Error(`Insufficient sandbox margin! Required ₹${charges.estimatedTotal.toLocaleString('en-IN')}, available ₹${stored.availableBalance.toLocaleString('en-IN')}.`);
  }

  stored.availableBalance = parseFloat((stored.availableBalance - charges.estimatedTotal).toFixed(2));
  const same = stored.positions.find(p => p.contractKey === contractKey && p.side === side);
  if (same) {
    const oldQty = same.lots * same.lotSize;
    const addQty = numLots * numLotSize;
    same.avgPrice = parseFloat((((same.avgPrice * oldQty) + (execPrice * addQty)) / (oldQty + addQty)).toFixed(2));
    same.lots += numLots;
    same.marginBlocked = parseFloat((same.marginBlocked + charges.marginRequired).toFixed(2));
  } else {
    stored.positions.push({
      id: `POS_${Date.now()}`,
      contractKey,
      contractLabel,
      underlying: upperUnderlying,
      instrumentType,
      optionType: instrumentType === 'OPT' ? optionType : 'FUT',
      strike: numStrike,
      expiry,
      side,
      lots: numLots,
      lotSize: numLotSize,
      avgPrice: execPrice,
      marginBlocked: charges.marginRequired,
      openedAt: new Date().toISOString()
    });
  }

  const orderRecord = {
    id: `FNO_${Date.now()}`,
    time: new Date().toISOString(),
    contractLabel,
    underlying: upperUnderlying,
    instrumentType,
    optionType: instrumentType === 'OPT' ? optionType : 'FUT',
    strike: numStrike,
    expiry,
    side,
    lots: numLots,
    lotSize: numLotSize,
    qty: charges.qty,
    price: execPrice,
    charges: charges.totalCharges,
    status: 'EXECUTED'
  };
  stored.orders.unshift(orderRecord);
  localStorage.setItem('guestFnoState', JSON.stringify(stored));

  return {
    success: true,
    message: `Sandbox F&O Order Executed: ${side} ${numLots} Lot (${charges.qty} Qty) of ${contractLabel} @ ₹${execPrice}`,
    updatedBalance: stored.availableBalance,
    order: orderRecord
  };
};

// === LINKED BANK ACCOUNTS, RAZORPAY & REAL BROKER APIS ===
export const fetchBankOverview = async () => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/bank/accounts`, { headers: getHeaders() });
      const json = await handleResponse(res);
      if (json && json.success) return json;
    } catch (err) {
      console.warn('Backend unavailable for bank accounts, using guest store:', err.message);
    }
  }
  const guestBank = JSON.parse(localStorage.getItem('guestBankState') || JSON.stringify({
    availableBalance: 125000,
    accounts: [
      { id: 'BANK_DEFAULT_1', accountHolder: 'Guest Investor', bankName: 'HDFC Bank', maskedAccount: 'XXXX-XXXX-4821', ifsc: 'HDFC0000240', isPrimary: true, verified: true }
    ],
    transactions: []
  }));
  return { success: true, ...guestBank };
};

export const linkBankAccount = async (payload) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/bank/accounts`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload)
      });
      return await handleResponse(res);
    } catch (err) {
      if (err.message && (err.message.includes('Invalid') || err.message.includes('required') || err.message.includes('digits'))) {
        throw err;
      }
    }
  }

  const cleanAcc = String(payload.accountNumber || '').replace(/\s+/g, '');
  if (!/^\d{8,18}$/.test(cleanAcc)) throw new Error('Account number must be 8 to 18 digits.');
  const cleanIfsc = String(payload.ifsc || '').toUpperCase().trim();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) throw new Error('Invalid IFSC code format (e.g. HDFC0000240).');

  const guestBank = await fetchBankOverview();
  const accounts = (guestBank.accounts || []).map(a => ({ ...a, isPrimary: false }));
  const newBank = {
    id: `BANK_${Date.now()}`,
    accountHolder: payload.accountHolder.trim(),
    bankName: payload.bankName.trim(),
    maskedAccount: `XXXX-XXXX-${cleanAcc.slice(-4)}`,
    ifsc: cleanIfsc,
    isPrimary: true,
    verified: true
  };
  accounts.unshift(newBank);
  localStorage.setItem('guestBankState', JSON.stringify({ ...guestBank, accounts }));
  return { success: true, message: `Bank account ${newBank.bankName} (${newBank.maskedAccount}) linked.`, account: newBank, accounts };
};

export const removeBankAccount = async (id) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/bank/accounts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      return await handleResponse(res);
    } catch (err) {}
  }
  const guestBank = await fetchBankOverview();
  const accounts = (guestBank.accounts || []).filter(b => b.id !== id);
  if (accounts.length > 0 && !accounts.some(b => b.isPrimary)) accounts[0].isPrimary = true;
  localStorage.setItem('guestBankState', JSON.stringify({ ...guestBank, accounts }));
  return { success: true, accounts };
};

export const createRazorpayDepositOrder = async (amount) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/razorpay/create-order`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ amount })
      });
      return await handleResponse(res);
    } catch (err) {
      if (err.message && err.message.includes('Minimum')) throw err;
    }
  }
  return {
    success: true,
    mode: 'SANDBOX_SIMULATION',
    keyId: 'rzp_test_finnexa_sandbox',
    order: { id: `order_sbx_${Date.now()}`, amount: Math.round(parseFloat(amount) * 100), currency: 'INR' }
  };
};

export const verifyRazorpayDeposit = async (payload) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/razorpay/verify`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(payload)
      });
      return await handleResponse(res);
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }

  const guestBank = await fetchBankOverview();
  const numAmt = parseFloat(payload.amount);
  guestBank.availableBalance = parseFloat(((guestBank.availableBalance ?? 125000) + numAmt).toFixed(2));
  guestBank.transactions = guestBank.transactions || [];
  guestBank.transactions.unshift({
    id: payload.razorpay_payment_id || `RZP_${Date.now()}`,
    payment_date: new Date().toISOString(),
    description: `Deposit via ${payload.method || 'Razorpay UPI'} (${payload.razorpay_order_id})`,
    debit: 0,
    credit: numAmt,
    status: 'COMPLETED'
  });
  localStorage.setItem('guestBankState', JSON.stringify(guestBank));
  syncGuestPortfolioBalance(guestBank.availableBalance);
  return {
    success: true,
    message: `₹${numAmt.toLocaleString('en-IN')} added via ${payload.method || 'Razorpay UPI'} (Sandbox).`,
    availableBalance: guestBank.availableBalance
  };
};

export const withdrawToBank = async ({ amount, bankAccountId, bankLabel }) => {
  const token = localStorage.getItem('authToken');
  if (token) {
    try {
      const res = await fetch(`${API_BASE_URL}/funds/withdraw`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ amount, bankAccountId, bankLabel })
      });
      return await handleResponse(res);
    } catch (err) {
      if (!isNetworkError(err)) throw err;
    }
  }

  const guestBank = await fetchBankOverview();
  const numAmt = parseFloat(amount);
  if ((guestBank.availableBalance ?? 125000) < numAmt) {
    throw new Error('Insufficient wallet balance for withdrawal.');
  }
  guestBank.availableBalance = parseFloat(((guestBank.availableBalance ?? 125000) - numAmt).toFixed(2));
  guestBank.transactions = guestBank.transactions || [];
  guestBank.transactions.unshift({
    id: `WIT_${Date.now()}`,
    payment_date: new Date().toISOString(),
    description: `IMPS Withdrawal to ${bankLabel || 'Linked Bank Account'} (Sandbox)`,
    debit: numAmt,
    credit: 0,
    status: 'COMPLETED'
  });
  localStorage.setItem('guestBankState', JSON.stringify(guestBank));
  syncGuestPortfolioBalance(guestBank.availableBalance);
  return {
    success: true,
    message: `₹${numAmt.toLocaleString('en-IN')} withdrawal initiated to ${bankLabel || 'Linked Bank'} (Sandbox).`,
    availableBalance: guestBank.availableBalance
  };
};

export const fetchSupportedBrokers = async () => {
  try {
    const res = await fetch(`${API_BASE_URL}/broker/supported`);
    const json = await handleResponse(res);
    if (json && Array.isArray(json.data)) return json.data;
  } catch (err) {}
  return [
    { id: 'DHAN', name: 'DhanHQ', authFields: ['clientId', 'accessToken'], docsHint: 'web.dhan.co -> My Profile -> Access DhanHQ APIs' },
    { id: 'UPSTOX', name: 'Upstox API v2', authFields: ['apiKey', 'accessToken'], docsHint: 'account.upstox.com/developer/apps' },
    { id: 'ZERODHA', name: 'Zerodha Kite Connect', authFields: ['apiKey', 'accessToken'], docsHint: 'developers.kite.trade' },
    { id: 'ANGELONE', name: 'Angel One SmartAPI', authFields: ['clientId', 'apiKey', 'accessToken'], docsHint: 'smartapi.angelbroking.com' }
  ];
};

export const fetchBrokerStatus = async () => {
  const token = localStorage.getItem('authToken');
  if (!token) return { success: true, tradingMode: 'PAPER', connected: false, broker: null };
  try {
    const res = await fetch(`${API_BASE_URL}/broker/status`, { headers: getHeaders() });
    return await handleResponse(res);
  } catch (err) {
    return { success: true, tradingMode: 'PAPER', connected: false, broker: null };
  }
};

export const connectBrokerAccount = async (payload) => {
  const res = await fetch(`${API_BASE_URL}/broker/connect`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  return await handleResponse(res);
};

export const setBrokerTradingMode = async (mode) => {
  const res = await fetch(`${API_BASE_URL}/broker/mode`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ mode })
  });
  return await handleResponse(res);
};

export const disconnectBrokerAccount = async () => {
  const res = await fetch(`${API_BASE_URL}/broker/disconnect`, {
    method: 'POST',
    headers: getHeaders()
  });
  return await handleResponse(res);
};

export const fetchBrokerLiveFunds = async () => {
  const res = await fetch(`${API_BASE_URL}/broker/funds`, { headers: getHeaders() });
  return await handleResponse(res);
};

export const fetchBrokerLiveHoldings = async () => {
  const res = await fetch(`${API_BASE_URL}/broker/holdings`, { headers: getHeaders() });
  return await handleResponse(res);
};

export const placeLiveBrokerOrder = async (payload) => {
  const res = await fetch(`${API_BASE_URL}/broker/order`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });
  return await handleResponse(res);
};

