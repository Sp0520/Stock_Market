const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./config/db');
let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {}

// Import default data as static fallbacks
const {
  STOCKS_DATABASE,
  MARKET_INDICES,
  INDIAN_IPOS,
  MUTUAL_FUNDS,
  INDIAN_MARKET_NEWS,
  CORPORATE_ACTIONS
} = require('./data/stocksData');

const NSE_EQUITY_MASTER = require('./data/nseEquityMaster.json');
const BSE_EQUITY_MASTER = require('./data/bseEquityMaster.json');

const { calculateTradeCharges, marketEvents, getIndianMarketStatus } = require('./services/marketEngine');
const { generateAiInsights } = require('./services/aiEngine');
const {
  FNO_UNDERLYINGS,
  buildOptionChain,
  calculateFnoCharges,
  getFallbackSpotPrice
} = require('./services/fnoEngine');
const {
  SUPPORTED_BROKERS,
  fetchBrokerFunds,
  fetchBrokerHoldings,
  placeBrokerOrder,
  createRazorpayOrder,
  verifyRazorpaySignature,
  getRazorpayOrder,
  markRazorpayOrderPaid,
  isRazorpayPaymentUsed
} = require('./services/brokerEngine');
const {
  NODE_ENV,
  IS_PRODUCTION,
  PORT,
  JWT_SECRET,
  JWT_SECRET_IS_PERSISTENT,
  ENCRYPTION_KEY_IS_PERSISTENT,
  ADMIN_EMAIL,
  ADMIN_MOBILE,
  ADMIN_PASSWORD,
  CORS_ORIGINS,
  APP_VERSION
} = require('./config/env');
const { authenticateToken, optionalAuthenticateToken, requireAdmin } = require('./middleware/authMiddleware');
const errorHandler = require('./middleware/errorHandler');
const {
  securityHeaders,
  createRateLimiter,
  parsePositiveInteger,
  parsePositiveAmount
} = require('./middleware/security');
const { encryptObject, decryptObject } = require('./utils/crypto');
const logger = require('./utils/logger');
const { logAuditEvent, getClientIp } = require('./services/auditService');
const { ensureExtendedSchema } = require('./services/persistenceService');
const {
  persistIpoDb,
  deleteIpoDb,
  persistIpoApplicationDb,
  persistMutualFundHoldingDb,
  deleteMutualFundHoldingDb,
  upsertSipPlanDb,
  persistFnoPositionDb,
  persistBankAccountDb
} = require('./services/dataRepo');
const { hydrateUserExtendedDataFromDb } = require('./services/portfolioHydrator');
const { computePortfolioXirr } = require('./services/xirrService');
const { processDueSips } = require('./services/sipScheduler');
const { getBrokerFeedStatus } = require('./services/brokerFeedBridge');
const { requestObservability, getObservabilitySnapshot } = require('./middleware/observability');
const { gzipCompression } = require('./middleware/compression');
const { revokeToken } = require('./utils/tokenRevocation');
const { mapWithConcurrency, createCircuitBreaker } = require('./utils/concurrency');
const triggersRouter = require('./routes/triggers');
const logosRouter = require('./routes/logos');
const createAnalyticsRouter = require('./routes/analytics');
const createAnnouncementsRouter = require('./routes/announcements');

const formatBseMarketCap = (mcCr) => {
  if (!mcCr || mcCr <= 0) return 'BSE Listed';
  if (mcCr >= 100000) return `₹${(mcCr / 100000).toFixed(2)} Lakh Cr`;
  return `₹${mcCr.toLocaleString('en-IN')} Cr`;
};

const NSE_SYMBOL_SET = new Set(NSE_EQUITY_MASTER.map(item => item.s));
const BSE_SYMBOL_SET = new Set(BSE_EQUITY_MASTER.map(item => item.s));

// Unified A-Z Indian Equity Directory (2,661 NSE + 5,287 BSE = 7,948 listings)
const RICH_STOCKS_MAP = new Map(STOCKS_DATABASE.map(s => [s.symbol.toUpperCase(), s]));
const ALL_STOCKS_DIRECTORY = (() => {
  const combined = STOCKS_DATABASE.map(s => ({ ...s, displaySymbol: s.symbol }));

  for (const item of NSE_EQUITY_MASTER) {
    if (!RICH_STOCKS_MAP.has(item.s)) {
      combined.push({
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
    combined.push({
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

  combined.sort((a, b) => (a.displaySymbol || a.symbol).localeCompare(b.displaySymbol || b.symbol) || a.exchange.localeCompare(b.exchange));
  return combined;
})();
const ALL_STOCKS_MAP = new Map(ALL_STOCKS_DIRECTORY.map(s => [s.symbol.toUpperCase(), s]));

const app = express();

// Trust first reverse proxy hop (Render / Apache / Nginx) so req.ip is accurate
app.set('trust proxy', 1);

// Security headers, request-ID observability, gzip compression & hardened CORS
app.use(securityHeaders);
app.use(requestObservability);
app.use(gzipCompression());
app.use(cors({
  origin: (origin, callback) => {
    // Allow non-browser / same-origin requests or explicitly allowlisted origins
    if (!origin || !CORS_ORIGINS || CORS_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    if (!IS_PRODUCTION) return callback(null, true);
    return callback(new Error('Origin not allowed by CORS policy'));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));

// Rate limiters for sensitive endpoints
const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.'
});
const otpRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  message: 'Too many OTP requests. Please try again later.'
});
const orderRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Order rate limit reached. Please slow down.'
});
const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  message: 'Too many API requests. Please slow down.'
});

app.use('/api/', (req, res, next) => {
  if (req.path === '/health' || req.path.startsWith('/stream/')) return next();
  return apiRateLimiter(req, res, next);
});
app.use('/api/auth/login', authRateLimiter);
app.use('/api/auth/signup', authRateLimiter);
app.use('/api/auth/send-otp', otpRateLimiter);
app.use('/api/auth/forgot-password', otpRateLimiter);
app.use('/api/auth/reset-password', authRateLimiter);

// Health Check & Market Status Endpoints
app.get('/api/health', async (req, res) => {
  let dbStatus = 'disconnected';
  try {
    await db.query('SELECT 1');
    dbStatus = 'connected';
  } catch {
    dbStatus = 'fallback_in_memory';
  }
  const marketStatus = getIndianMarketStatus();
  res.json({
    success: true,
    status: 'ok',
    version: APP_VERSION,
    env: NODE_ENV,
    uptimeSec: Math.round(process.uptime()),
    db: dbStatus,
    marketStatus,
    metrics: getObservabilitySnapshot(),
    timestamp: new Date().toISOString()
  });
});

// Real-Time Server-Sent Events (SSE) Market Tick Stream
app.get('/api/stream/market', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const sendPayload = (payload) => {
    try {
      res.write(`event: tick\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // ignore closed socket
    }
  };

  // Send immediate snapshot
  sendPayload({
    timestamp: new Date().toISOString(),
    dataMode: getIndianMarketStatus().isOpen ? 'SIMULATED_LIVE_HOURS' : 'SIMULATED_AFTER_HOURS',
    marketStatus: getIndianMarketStatus(),
    indices: MARKET_INDICES,
    stocks: STOCKS_DATABASE.slice(0, 20).map((s) => ({
      symbol: s.symbol,
      price: s.price,
      change: s.change,
      changePercent: s.changePercent
    }))
  });

  const onTick = (payload) => sendPayload(payload);
  marketEvents.on('tick', onTick);

  // Resolve optional authenticated user from query token for private trigger notifications
  let streamUserId = null;
  const queryToken = typeof req.query?.token === 'string' ? req.query.token.trim() : '';
  if (queryToken) {
    try {
      const decoded = jwt.verify(queryToken, JWT_SECRET);
      streamUserId = decoded?.id ?? null;
    } catch {
      streamUserId = null;
    }
  }

  const onTrigger = (order) => {
    if (!streamUserId || !order || String(order.userId) !== String(streamUserId)) return;
    try {
      res.write(`event: trigger\ndata: ${JSON.stringify({
        id: order.id,
        symbol: order.symbol,
        side: order.side,
        triggerType: order.triggerType,
        triggerPrice: order.triggerPrice,
        triggeredPrice: order.triggeredPrice,
        qty: order.qty,
        triggeredAt: order.triggeredAt
      })}\n\n`);
    } catch {
      // ignore closed socket
    }
  };
  marketEvents.on('trigger', onTrigger);

  const onSipExecuted = (summary) => {
    if (!streamUserId || !summary || String(summary.userId) !== String(streamUserId)) return;
    try {
      res.write(`event: sip\ndata: ${JSON.stringify(summary)}\n\n`);
    } catch {
      // ignore closed socket
    }
  };
  marketEvents.on('sip_executed', onSipExecuted);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      // ignore
    }
  }, 25000);
  if (heartbeat.unref) heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    marketEvents.off('tick', onTick);
    marketEvents.off('trigger', onTrigger);
    marketEvents.off('sip_executed', onSipExecuted);
  });
});

// Exclusive Platform Administrator Account (single owner-only admin ID)
const ADMIN_PASSWORD_HASH = bcrypt.hashSync(ADMIN_PASSWORD, 10);
const ADMIN_ACCOUNT = {
  id: 9001,
  firstname: 'Sneh',
  lastname: 'Admin',
  email: ADMIN_EMAIL,
  role: 'admin',
  password: ADMIN_PASSWORD_HASH,
  mobile: ADMIN_MOBILE,
  pan: 'ADMIN0001A',
  address: 'FinNexa Platform HQ, BKC, Mumbai - 400051',
  availableBalance: 500000.00
};

const isAdminIdentifier = (identifier) => {
  const normalized = String(identifier || '').trim().toLowerCase();
  return normalized === ADMIN_ACCOUNT.email || normalized === ADMIN_ACCOUNT.mobile;
};

// Global In-Memory Fallback Store (for Sandbox deployments where MySQL is not connected)
// Global In-Memory Fallback Store (for Sandbox deployments where MySQL is not connected)
const IN_MEMORY_USERS = [];
let IN_MEMORY_IPOS = JSON.parse(JSON.stringify(INDIAN_IPOS));
let IN_MEMORY_MUTUAL_FUNDS = JSON.parse(JSON.stringify(MUTUAL_FUNDS));
let IN_MEMORY_ANNOUNCEMENTS = [
  { id: 1, title: 'NSE & BSE Special Trading Session', category: 'MARKET_ALERT', message: 'Special live trading session scheduled this Saturday for Disaster Recovery site switch.', severity: 'INFO', date: 'Today' },
  { id: 2, title: 'SEBI Investor Protection Advisory', category: 'REGULATORY', message: 'Never share your trading passwords or OTPs with unauthorized entities.', severity: 'WARNING', date: 'Yesterday' }
];

const getHoldingSymbol = (h) => String(h?.symbol || h?.stock_name || '').toUpperCase().trim();
const getHoldingAvgPrice = (h) => parseFloat(h?.avgPrice ?? h?.purchase_price ?? 0) || 0;
const findUserHolding = (holdings, cleanedSymbol) => {
  const bare = cleanedSymbol.replace(/\.NS$|\.BO$/i, '');
  return (holdings || []).find((h) => {
    const hSym = getHoldingSymbol(h);
    const hBare = hSym.replace(/\.NS$|\.BO$/i, '');
    return hSym === cleanedSymbol || hBare === bare;
  });
};

const isAdminUserId = (userId) => parseInt(userId, 10) === ADMIN_ACCOUNT.id;

const createDefaultSessionData = (parsedId, initialBalanceOverride = null) => {
  const isAdminSession = parsedId === ADMIN_ACCOUNT.id;
  const startingBalance =
    initialBalanceOverride !== null && Number.isFinite(initialBalanceOverride)
      ? initialBalanceOverride
      : (isAdminSession ? ADMIN_ACCOUNT.availableBalance : 125000.00);

  return {
    id: parsedId,
    firstname: isAdminSession ? ADMIN_ACCOUNT.firstname : "Rahul",
    lastname: isAdminSession ? ADMIN_ACCOUNT.lastname : "Sharma",
    email: isAdminSession ? ADMIN_ACCOUNT.email : "rahul.sharma@investor.in",
    role: isAdminSession ? "admin" : "user",
    password: isAdminSession ? ADMIN_ACCOUNT.password : "",
    mobile: isAdminSession ? ADMIN_ACCOUNT.mobile : "9876543210",
    pan: isAdminSession ? ADMIN_ACCOUNT.pan : "ABCDE1234F",
    address: isAdminSession ? ADMIN_ACCOUNT.address : "A-404, Tech Park Heights, BKC, Mumbai - 400051",
    availableBalance: startingBalance,
    holdings: isAdminSession
      ? [
          { stock_name: "RELIANCE.NS", symbol: "RELIANCE.NS", purchase_price: 2820.00, avgPrice: 2820.00, qty: 10, investmentValue: 28200.00, status: 1 },
          { stock_name: "TCS.NS", symbol: "TCS.NS", purchase_price: 3550.00, avgPrice: 3550.00, qty: 5, investmentValue: 17750.00, status: 1 }
        ]
      : [
          { stock_name: "TCS.NS", symbol: "TCS.NS", purchase_price: 3550.00, avgPrice: 3550.00, qty: 120, investmentValue: 426000.00, status: 1 },
          { stock_name: "RELIANCE.NS", symbol: "RELIANCE.NS", purchase_price: 2820.00, avgPrice: 2820.00, qty: 85, investmentValue: 239700.00, status: 1 },
          { stock_name: "HDFCBANK.NS", symbol: "HDFCBANK.NS", purchase_price: 1510.00, avgPrice: 1510.00, qty: 120, investmentValue: 181200.00, status: 1 }
        ],
    mfHoldings: isAdminSession
      ? []
      : [
          {
            id: 1,
            fundId: "mf-1",
            fundName: "Parag Parikh Flexi Cap Fund Direct-Growth",
            category: "Flexi Cap",
            folioNumber: "FOLIO-PPF-88219",
            units: 339.9433,
            investedAmount: 25000.00,
            averageNav: 73.54,
            currentNav: 88.25,
            currentValue: 30000.00,
            purchaseDate: "2024-03-15"
          },
          {
            id: 2,
            fundId: "mf-5",
            fundName: "SBI Nifty 50 Index Fund Direct-Growth",
            category: "Index Funds",
            folioNumber: "FOLIO-SBI-44129",
            units: 102.5641,
            investedAmount: 20000.00,
            averageNav: 195.00,
            currentNav: 218.45,
            currentValue: 22405.13,
            purchaseDate: "2024-05-10"
          }
        ],
    sipPlans: isAdminSession
      ? []
      : [
          {
            id: 1,
            sipCode: "SIP-PPF-001",
            fundId: "mf-1",
            fundName: "Parag Parikh Flexi Cap Fund Direct-Growth",
            frequency: "MONTHLY",
            installmentAmount: 5000.00,
            sipDay: 10,
            durationMonths: 36,
            expectedReturn: 15.00,
            status: "ACTIVE",
            installmentsPaid: 6,
            totalInvested: 30000.00,
            unitsAllocated: 365.1250,
            currentNav: 88.25,
            currentValue: 32222.28,
            nextInstallmentDate: "2026-11-10",
            startDate: "2024-05-10"
          },
          {
            id: 2,
            sipCode: "SIP-SBI-002",
            fundId: "mf-5",
            fundName: "SBI Nifty 50 Index Fund Direct-Growth",
            frequency: "MONTHLY",
            installmentAmount: 3000.00,
            sipDay: 15,
            durationMonths: 60,
            expectedReturn: 13.00,
            status: "ACTIVE",
            installmentsPaid: 4,
            totalInvested: 12000.00,
            unitsAllocated: 56.4020,
            currentNav: 218.45,
            currentValue: 12321.02,
            nextInstallmentDate: "2026-11-15",
            startDate: "2024-07-15"
          }
        ],
    ipoApplications: isAdminSession
      ? []
      : [
          {
            id: 1,
            applicationNo: "IPO-APP-2026-1001",
            ipoId: "ipo-1",
            company: "Swiggy Limited",
            investorCategory: "RETAIL",
            lots: 1,
            bidPrice: 390.00,
            totalAmount: 14820.00,
            upiId: "rahul@okaxis",
            status: "ALLOTTED",
            allottedShares: 38,
            refundAmount: 0.00,
            appliedAt: "2024-11-06T10:30:00Z"
          }
        ],
    transactions: [
      {
        id: "DEP_INIT",
        payment_date: new Date().toISOString(),
        payment_id: isAdminSession ? "ADMIN_SANDBOX_INIT" : "DEP_10001",
        description: isAdminSession ? "Admin Personal Testing Wallet Initialized" : "Welcome Wallet Fund Bonus",
        status: "COMPLETED",
        debit: 0,
        credit: startingBalance
      }
    ],
    watchlist: ["RELIANCE", "TCS", "INFY", "HDFCBANK", "ICICIBANK"],
    orders: isAdminSession
      ? []
      : [
          { id: 1, symbol: "RELIANCE.NS", exchange: "NSE", type: "BUY", order_category: "LIMIT", qty: 85, price: 2820.00, status: "EXECUTED", time: new Date().toISOString(), executed_price: 2820.00, charges: 25.50 },
          { id: 2, symbol: "TCS.NS", exchange: "NSE", type: "BUY", order_category: "MARKET", qty: 120, price: 3550.00, status: "EXECUTED", time: new Date().toISOString(), executed_price: 3550.00, charges: 18.20 }
        ],
    fnoPositions: [],
    fnoOrders: [],
    bankAccounts: [
      {
        id: isAdminSession ? 'BANK_ADMIN_1' : 'BANK_DEFAULT_1',
        accountHolder: isAdminSession ? `${ADMIN_ACCOUNT.firstname} ${ADMIN_ACCOUNT.lastname}` : 'Rahul Sharma',
        bankName: 'HDFC Bank',
        maskedAccount: isAdminSession ? 'XXXX-XXXX-9001' : 'XXXX-XXXX-4821',
        ifsc: 'HDFC0000240',
        isPrimary: true,
        verified: true
      }
    ],
    brokerSession: null,
    tradingMode: 'PAPER'
  };
};

const getUserSessionData = (userId) => {
  const parsedId = parseInt(userId, 10) || 1;
  let user = IN_MEMORY_USERS.find(u => u.id === parsedId);
  if (!user) {
    user = createDefaultSessionData(parsedId);
    IN_MEMORY_USERS.push(user);
  }
  return user;
};

const syncUserBalanceAndTxnsFromDb = async (userId) => {
  const user = getUserSessionData(userId);
  if (isAdminUserId(userId)) {
    return user;
  }
  try {
    const [userRows] = await db.query(
      "SELECT firstname, lastname, email, mobile_number, PANCARD_number, address, available_balance FROM users WHERE id=?",
      [userId]
    );
    if (userRows && userRows[0]) {
      const row = userRows[0];
      if (row.firstname) user.firstname = row.firstname;
      if (row.lastname) user.lastname = row.lastname;
      if (row.email) user.email = row.email;
      if (row.mobile_number) user.mobile = row.mobile_number;
      if (row.PANCARD_number) user.pan = row.PANCARD_number;
      if (row.address) user.address = row.address;
      user.availableBalance = parseFloat(row.available_balance);
      const [txnRows] = await db.query(
        "SELECT id, payment_date, payment_id, description, status, debit, credit FROM users_transaction WHERE user_id=? ORDER BY payment_date DESC, id DESC LIMIT 50",
        [userId]
      );
      if (Array.isArray(txnRows)) {
        user.transactions = txnRows.map((t) => ({
          id: t.payment_id || t.id,
          payment_date: t.payment_date ? new Date(t.payment_date).toISOString() : new Date().toISOString(),
          payment_id: t.payment_id,
          description: t.description,
          status: t.status || 'COMPLETED',
          debit: parseFloat(t.debit) || 0,
          credit: parseFloat(t.credit) || 0
        }));
      }
      // Sync REAL stock holdings from MySQL so /api/portfolio/unified, /api/ai/insights,
      // and /api/portfolio/tax-report match /api/portfolio & /api/orders/place exactly
      try {
        const [holdingRows] = await db.query(
          `SELECT stock_name,
                  SUM(qty) AS qty,
                  SUM(purchase_price * qty) / SUM(qty) AS avgPrice,
                  SUM(purchase_price * qty) AS investmentValue
           FROM stock_details
           WHERE user_id=? AND status=1
           GROUP BY stock_name`,
          [userId]
        );
        if (Array.isArray(holdingRows)) {
          user.holdings = holdingRows
            .filter((h) => (parseInt(h.qty, 10) || 0) > 0)
            .map((h) => {
              const qty = parseInt(h.qty, 10) || 0;
              const avg = parseFloat(h.avgPrice) || 0;
              return {
                stock_name: h.stock_name,
                symbol: h.stock_name,
                qty,
                avgPrice: parseFloat(avg.toFixed(2)),
                purchase_price: parseFloat(avg.toFixed(2)),
                investmentValue: parseFloat((parseFloat(h.investmentValue) || qty * avg).toFixed(2)),
                status: 1
              };
            });
        }
      } catch (hErr) {
        logger.debug('Holdings DB sync skipped', { reason: hErr.message });
      }
      // Sync REAL executed orders from MySQL as well
      try {
        const [orderRows] = await db.query(
          "SELECT id, symbol, exchange, type, order_category, qty, price, status, executed_price, charges, time FROM orders WHERE user_id=? ORDER BY time DESC LIMIT 100",
          [userId]
        );
        if (Array.isArray(orderRows)) {
          user.orders = orderRows.map((o) => ({
            id: `ORD-${o.id}`,
            symbol: o.symbol,
            exchange: o.exchange || 'NSE',
            type: o.type,
            order_category: o.order_category,
            orderCategory: o.order_category,
            qty: parseInt(o.qty, 10) || 0,
            price: parseFloat(o.price) || 0,
            status: o.status || 'EXECUTED',
            executed_price: o.executed_price ? parseFloat(o.executed_price) : parseFloat(o.price) || 0,
            charges: parseFloat(o.charges) || 0,
            time: o.time ? new Date(o.time).toISOString() : new Date().toISOString()
          }));
        }
      } catch (oErr) {
        logger.debug('Orders DB sync skipped', { reason: oErr.message });
      }
    }
  } catch (err) {
    // DB unavailable or unseeded; keep in-memory session state
  }
  await hydrateUserExtendedDataFromDb(userId, user);
  return user;
};

// Auth middlewares imported from ./middleware/authMiddleware (single source of truth)

const INDEX_TICKER_MAP = {
  "NIFTY 50": "^NSEI",
  "SENSEX": "^BSESN",
  "NIFTY BANK": "^NSEBANK",
  "BANK NIFTY": "^NSEBANK",
  "USD/INR": "USDINR=X",
  "NIFTY IT": "^CNXIT",
  "INDIA VIX": "^INDIAVIX",
  "FINNIFTY": "^CNXFIN",
  "NIFTY MIDCAP": "^NSEMDCP50",
  "NIFTY NEXT 50": "^NSMIDCP",
  "NIFTY PHARMA": "^CNXPHARMA",
  "NIFTY FMCG": "^CNXFMCG",
  "NIFTY METAL": "^CNXMETAL",
  "NIFTY REALTY": "^CNXREALTY",
  "NIFTY PSE": "^CNXPSE",
  "NIFTY INFRA": "^CNXINFRA"
};

function findMarketIndex(symbol) {
  const upper = (symbol || '').toUpperCase().trim();
  return MARKET_INDICES.find(m =>
    m.symbol.toUpperCase() === upper ||
    (upper === 'BANK NIFTY' && m.symbol.toUpperCase() === 'NIFTY BANK') ||
    (upper === 'NIFTY BANK' && m.symbol.toUpperCase() === 'BANK NIFTY')
  );
}

// Helper: Clean ticker symbol
function cleanTickerSymbol(symbol) {
  let ticker = (symbol || '').toUpperCase().trim();
  if (!ticker) return '';
  if (INDEX_TICKER_MAP[ticker]) {
    return INDEX_TICKER_MAP[ticker];
  }
  if (ticker.startsWith('^') || ticker.includes('=')) {
    return ticker;
  }
  if (ticker.endsWith('.BSE')) {
    ticker = ticker.replace('.BSE', '.BO');
  }
  if (!ticker.includes('.')) {
    const usTickers = ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'META', 'NVDA', 'NFLX', 'AMD', 'INTC'];
    if (!usTickers.includes(ticker)) {
      if (!RICH_STOCKS_MAP.has(ticker) && !NSE_SYMBOL_SET.has(ticker) && BSE_SYMBOL_SET.has(ticker)) {
        ticker = ticker + '.BO';
      } else {
        ticker = ticker + '.NS';
      }
    }
  }
  return ticker;
}

// Live Prices Cache & Yahoo Finance circuit breaker
const livePricesCache = {};
const yahooCircuitBreaker = createCircuitBreaker({ failureThreshold: 6, cooldownMs: 45_000 });

// Fetch live price from Yahoo Finance
async function fetchYahooPrice(ticker) {
  if (!yahooCircuitBreaker.canAttempt()) {
    return livePricesCache[ticker.toUpperCase()] || null;
  }
  const cleaned = cleanTickerSymbol(ticker);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleaned)}?range=1d&interval=1m`;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.0.0 Safari/537.36'
      }
    });
    if (!res.ok) throw new Error(`Yahoo Finance returned status ${res.status}`);
    const json = await res.json();
    yahooCircuitBreaker.recordSuccess();
    if (json && json.chart && json.chart.result && json.chart.result[0]) {
      const result = json.chart.result[0];
      const meta = result.meta || {};
      const price = meta.regularMarketPrice || 0;
      const prevClose = meta.chartPreviousClose || price;
      const change = price - prevClose;
      const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;
      
      let high = price;
      let low = price;
      let open = price;
      let volume = 0;
      if (result.indicators && result.indicators.quote && result.indicators.quote[0]) {
        const quote = result.indicators.quote[0];
        const validHighs = (quote.high || []).filter(h => h !== null);
        const validLows = (quote.low || []).filter(l => l !== null);
        const validOpens = (quote.open || []).filter(o => o !== null);
        const validVolumes = (quote.volume || []).filter(v => v !== null);
        if (validHighs.length) high = Math.max(...validHighs);
        if (validLows.length) low = Math.min(...validLows);
        if (validOpens.length) open = validOpens[0];
        if (validVolumes.length) volume = validVolumes.reduce((a, b) => a + b, 0);
      }

      const stockData = {
        symbol: ticker.toUpperCase(),
        cleanedSymbol: cleaned,
        price: parseFloat(price.toFixed(2)),
        prevClose: parseFloat(prevClose.toFixed(2)),
        change: parseFloat(change.toFixed(2)),
        changePercent: parseFloat(changePercent.toFixed(2)),
        high: parseFloat(high.toFixed(2)),
        low: parseFloat(low.toFixed(2)),
        open: parseFloat(open.toFixed(2)),
        fiftyTwoHigh: meta.fiftyTwoWeekHigh ? parseFloat(meta.fiftyTwoWeekHigh.toFixed(2)) : null,
        fiftyTwoLow: meta.fiftyTwoWeekLow ? parseFloat(meta.fiftyTwoWeekLow.toFixed(2)) : null,
        volume,
        exchange: meta.exchangeName || 'NSE',
        currency: meta.currency || 'INR',
        lastUpdated: new Date().toISOString()
      };
      
      // Update cache
      livePricesCache[ticker.toUpperCase()] = stockData;
      // Keep STOCKS_DATABASE synchronized so SSE ticker, sidebar, and AI use live prices too
      const bareSym = ticker.toUpperCase().replace(/\.NS$|\.BO$/i, '');
      const localMatch = STOCKS_DATABASE.find((s) => s.symbol.toUpperCase() === bareSym);
      if (localMatch && stockData.price > 0) {
        localMatch.price = stockData.price;
        localMatch.prevClose = stockData.prevClose;
        localMatch.change = stockData.change;
        localMatch.changePercent = stockData.changePercent;
        localMatch.high = stockData.high;
        localMatch.low = stockData.low;
        localMatch.open = stockData.open;
        if (stockData.fiftyTwoHigh) localMatch.fiftyTwoHigh = stockData.fiftyTwoHigh;
        if (stockData.fiftyTwoLow) localMatch.fiftyTwoLow = stockData.fiftyTwoLow;
      }
      return stockData;
    }
  } catch (err) {
    yahooCircuitBreaker.recordFailure();
    console.warn(`⚠️ Live price lookup failed for ${ticker}:`, err.message);
  }
  
  // Return cached or fallback if lookup fails
  return livePricesCache[ticker.toUpperCase()] || null;
}

// Background task to refresh top stocks prices with bounded concurrency
async function refreshStockCache() {
  const defaultSymbols = [
    'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 
    'SBIN', 'LT', 'ZOMATO', 'PAYTM', 'SWIGGY', 
    'HAL', 'BEL', 'ITC', 'TATAMOTORS', 'IRCTC',
    'ONGC', 'ADANIENT', 'NTPC', 'POWERGRID', 'SUNPHARMA', 'MARUTI'
  ];
  await mapWithConcurrency(defaultSymbols, 4, async (sym) => {
    const data = await fetchYahooPrice(sym);
    if (!data) {
      const localStock = STOCKS_DATABASE.find(s => s.symbol === sym);
      if (localStock) {
        livePricesCache[sym] = {
          symbol: sym,
          cleanedSymbol: cleanTickerSymbol(sym),
          price: localStock.price,
          prevClose: localStock.prevClose,
          change: localStock.change,
          changePercent: localStock.changePercent,
          high: localStock.high,
          low: localStock.low,
          open: localStock.open,
          volume: 1500000,
          exchange: 'NSE',
          currency: 'INR',
          lastUpdated: new Date().toISOString()
        };
      }
    }
  });
}

// Check if Indian market is open (Mon-Fri, 9:15 AM - 3:30 PM IST)
function getMarketStatus() {
  // Current time in IST (UTC+5:30)
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  const istTime = new Date(utc + (3600000 * 5.5));
  
  const day = istTime.getDay(); // 0 = Sunday, 6 = Saturday
  const hours = istTime.getHours();
  const minutes = istTime.getMinutes();
  const timeVal = hours * 100 + minutes;
  
  const isOpen = day >= 1 && day <= 5 && timeVal >= 915 && timeVal <= 1530;
  return {
    isOpen,
    statusText: isOpen ? "OPEN" : "MARKET CLOSED",
    lastUpdated: istTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }) + " IST"
  };
}

// Start background cache updates & Auto-SIP scheduler (skipped during automated tests)
let stockRefreshTimer = null;
let sipSchedulerTimer = null;
if (NODE_ENV !== 'test') {
  refreshStockCache();
  stockRefreshTimer = setInterval(refreshStockCache, 60000); // refresh every 1 minute
  if (stockRefreshTimer.unref) stockRefreshTimer.unref();

  sipSchedulerTimer = setInterval(() => {
    processDueSips({
      users: IN_MEMORY_USERS,
      funds: IN_MEMORY_MUTUAL_FUNDS,
      getNav: getLiveFundNav
    }).catch((err) => logger.warn('Auto-SIP scheduler tick failed', { message: err?.message }));
  }, 60 * 60 * 1000); // check hourly
  if (sipSchedulerTimer.unref) sipSchedulerTimer.unref();
}

// === AUTH VALIDATORS & OTP ENGINE ===
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com', 'tempmail.com', 'guerrillamail.com', '10minutemail.com',
  'yopmail.com', 'trashmail.com', 'fakeinbox.com', 'throwawaymail.com'
]);

const isValidEmail = (rawEmail) => {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) return false;
  const domain = email.split('@')[1];
  if (!domain || DISPOSABLE_EMAIL_DOMAINS.has(domain)) return false;
  return true;
};

const normalizeIndianMobile = (rawPhone) => {
  let digits = String(rawPhone || '').replace(/[\s\-()+]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  if (/^(\d)\1{9}$/.test(digits)) return null;
  return digits;
};

const isValidPan = (rawPan) => PAN_REGEX.test(String(rawPan || '').trim().toUpperCase());

const parseLoginIdentifier = (rawIdentifier) => {
  const trimmed = String(rawIdentifier || '').trim();
  if (!trimmed) return { valid: false, type: null, value: '' };
  if (trimmed.includes('@')) {
    const lower = trimmed.toLowerCase();
    return isValidEmail(lower)
      ? { valid: true, type: 'email', value: lower }
      : { valid: false, type: 'email', value: lower };
  }
  const normalizedPhone = normalizeIndianMobile(trimmed);
  return normalizedPhone
    ? { valid: true, type: 'mobile', value: normalizedPhone }
    : { valid: false, type: 'mobile', value: trimmed };
};

const IN_MEMORY_OTPS = new Map();
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 20 * 1000;

let smtpTransporter = null;
const getSmtpTransporter = () => {
  if (smtpTransporter) return smtpTransporter;
  if (!nodemailer || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  smtpTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
  return smtpTransporter;
};

const deliverOtp = async ({ email, mobile, otp, purpose }) => {
  const deliveredChannels = [];
  const purposeLabel =
    purpose === 'SIGNUP'
      ? 'Registration'
      : purpose === 'PASSWORD_RESET'
        ? 'Password Reset'
        : 'Login';
  const actionLabel =
    purpose === 'SIGNUP'
      ? 'account registration'
      : purpose === 'PASSWORD_RESET'
        ? 'password reset'
        : 'secure login';
  const subject = `Your FinNexa ${purposeLabel} OTP: ${otp}`;
  const textBody = `Your FinNexa 6-digit verification OTP is ${otp}. Valid for 5 minutes. Never share this code with anyone.`;
  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0b1021;color:#f8fafc;border-radius:16px;border:1px solid #1e293b;">
      <h2 style="margin:0 0 8px;color:#38bdf8;">FinNexa Security Verification</h2>
      <p style="margin:0 0 16px;color:#cbd5e1;font-size:14px;">Use the 6-digit OTP below to complete your ${actionLabel}:</p>
      <div style="font-size:28px;font-weight:800;letter-spacing:8px;text-align:center;padding:16px;background:#020617;border:1px solid #38bdf8;border-radius:12px;color:#ffffff;margin-bottom:16px;">${otp}</div>
      <p style="margin:0;color:#94a3b8;font-size:12px;">This code expires in 5 minutes. Never share your OTP with anyone.</p>
    </div>
  `;

  // 1A. Live Email via Nodemailer SMTP (Gmail / Outlook / Custom SMTP)
  const transporter = getSmtpTransporter();
  if (transporter && email) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"FinNexa Security" <${process.env.SMTP_USER}>`,
        to: email,
        subject,
        text: textBody,
        html: htmlBody
      });
      deliveredChannels.push('Email');
    } catch (e) {
      console.warn('SMTP Email OTP delivery failed:', e.message);
    }
  }

  // 1B. Live Email via Resend REST API (if SMTP didn't deliver and RESEND_API_KEY is set)
  if (!deliveredChannels.includes('Email') && process.env.RESEND_API_KEY && email) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || 'FinNexa Security <onboarding@resend.dev>',
          to: [email],
          subject,
          text: textBody,
          html: htmlBody
        })
      });
      if (r.ok) deliveredChannels.push('Email');
    } catch (e) {
      console.warn('Resend Email OTP delivery failed:', e.message);
    }
  }

  // 2A. Live SMS via Twilio REST API (if TWILIO_* vars are set)
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER && mobile) {
    try {
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const params = new URLSearchParams({
        To: `+91${mobile}`,
        From: process.env.TWILIO_FROM_NUMBER,
        Body: `FinNexa OTP: ${otp}. Valid for 5 minutes. Do not share.`
      });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });
      if (r.ok) deliveredChannels.push('SMS');
    } catch (e) {
      console.warn('Twilio SMS OTP delivery failed:', e.message);
    }
  }

  // 2B. Live SMS via Fast2SMS REST API (if Twilio didn't deliver and FAST2SMS_API_KEY is set)
  if (!deliveredChannels.includes('SMS') && process.env.FAST2SMS_API_KEY && mobile) {
    try {
      const r = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: process.env.FAST2SMS_API_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: otp,
          numbers: mobile
        })
      });
      if (r.ok) deliveredChannels.push('SMS');
    } catch (e) {
      console.warn('Fast2SMS OTP delivery failed:', e.message);
    }
  }

  return {
    liveDelivered: deliveredChannels.length > 0,
    deliveredChannels,
    channel: deliveredChannels.join(' & ') || (email && mobile ? 'Email & SMS' : email ? 'Email' : 'Mobile SMS')
  };
};

const createOtpChallenge = (purpose, keyIdentifier) => {
  const key = `${purpose}:${keyIdentifier}`;
  const existing = IN_MEMORY_OTPS.get(key);
  const now = Date.now();
  if (existing && (now - existing.createdAt) < OTP_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return { cooldown: true, waitSec };
  }
  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = bcrypt.hashSync(otp, 6);
  IN_MEMORY_OTPS.set(key, {
    otpHash,
    expiresAt: now + OTP_TTL_MS,
    attempts: 0,
    createdAt: now
  });
  return { cooldown: false, otp };
};

const verifyOtpChallenge = (purpose, keyIdentifier, rawOtp) => {
  const key = `${purpose}:${keyIdentifier}`;
  const otp = String(rawOtp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    return { ok: false, message: 'Please enter a valid 6-digit OTP.' };
  }
  const record = IN_MEMORY_OTPS.get(key);
  if (!record) {
    return { ok: false, message: 'OTP not requested or expired. Please request a new OTP.' };
  }
  if (Date.now() > record.expiresAt) {
    IN_MEMORY_OTPS.delete(key);
    return { ok: false, message: 'OTP has expired. Please request a new OTP.' };
  }
  record.attempts += 1;
  if (record.attempts > 5) {
    IN_MEMORY_OTPS.delete(key);
    return { ok: false, message: 'Too many invalid OTP attempts. Please request a new OTP.' };
  }
  if (!bcrypt.compareSync(otp, record.otpHash)) {
    return { ok: false, message: 'Incorrect OTP. Please check and try again.' };
  }
  IN_MEMORY_OTPS.delete(key);
  return { ok: true };
};

const findRegisteredUserByIdentifier = async (identifierType, identifierValue) => {
  let user = null;
  try {
    const query = identifierType === 'email'
      ? "SELECT * FROM users WHERE LOWER(email)=?"
      : "SELECT * FROM users WHERE mobile_number=?";
    const [rows] = await db.query(query, [identifierValue]);
    if (rows.length > 0) {
      const dbUser = rows[0];
      user = getUserSessionData(dbUser.id);
      user.firstname = dbUser.firstname;
      user.lastname = dbUser.lastname;
      user.email = String(dbUser.email || '').toLowerCase();
      user.role = 'user';
      user.password = dbUser.password;
      user.mobile = dbUser.mobile_number;
      user.pan = dbUser.PANCARD_number;
      user.address = dbUser.address;
      user.availableBalance = parseFloat(dbUser.available_balance);
    }
  } catch (dbErr) {
    console.warn("MySQL user lookup failed, checking in-memory users:", dbErr.message);
  }

  if (!user) {
    const memUser = IN_MEMORY_USERS.find(u =>
      u.id !== ADMIN_ACCOUNT.id &&
      u.password &&
      (identifierType === 'email'
        ? String(u.email || '').toLowerCase() === identifierValue
        : normalizeIndianMobile(u.mobile) === identifierValue)
    );
    if (memUser) user = memUser;
  }
  return user;
};

app.post('/api/auth/send-otp', async (req, res) => {
  const purpose = String(req.body.purpose || 'LOGIN').toUpperCase();
  if (!['SIGNUP', 'LOGIN'].includes(purpose)) {
    return res.status(400).json({ success: false, message: 'Invalid OTP purpose.' });
  }

  try {
    if (purpose === 'SIGNUP') {
      const firstname = String(req.body.firstname || '').trim();
      const lastname = String(req.body.lastname || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const mobile = normalizeIndianMobile(req.body.mobile_number);
      const pan = String(req.body.pan_number || '').trim().toUpperCase();
      const address = String(req.body.address || '').trim();
      const password = String(req.body.password || '');
      const confirm_password = String(req.body.confirm_password || '');

      if (!firstname || !lastname || !address) {
        return res.status(400).json({ success: false, message: 'First name, last name, and address are required.' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid email address (temporary/disposable emails are not allowed).' });
      }
      if (!mobile) {
        return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' });
      }
      if (!isValidPan(pan)) {
        return res.status(400).json({ success: false, message: 'Please enter a valid 10-character PAN (e.g. ABCDE1234F).' });
      }
      if (password.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters long.' });
      }
      if (password !== confirm_password) {
        return res.status(400).json({ success: false, message: 'Passwords do not match.' });
      }
      if (isAdminIdentifier(email) || isAdminIdentifier(mobile) || pan === ADMIN_ACCOUNT.pan) {
        return res.status(403).json({ success: false, message: 'This account identifier is reserved for platform administration.' });
      }

      let existingUser = null;
      try {
        const [existing] = await db.query(
          "SELECT email, mobile_number, PANCARD_number FROM users WHERE LOWER(email)=? OR mobile_number=? OR UPPER(PANCARD_number)=?",
          [email, mobile, pan]
        );
        if (existing.length > 0) existingUser = existing[0];
      } catch (dbErr) {}
      if (!existingUser) {
        existingUser = IN_MEMORY_USERS.find(u =>
          String(u.email || '').toLowerCase() === email ||
          normalizeIndianMobile(u.mobile) === mobile ||
          String(u.pan || '').toUpperCase() === pan
        );
      }
      if (existingUser) {
        if (String(existingUser.email || '').toLowerCase() === email) return res.status(400).json({ success: false, message: 'Email already registered.' });
        if (normalizeIndianMobile(existingUser.mobile_number || existingUser.mobile) === mobile) return res.status(400).json({ success: false, message: 'Mobile number already registered.' });
        if (String(existingUser.PANCARD_number || existingUser.pan || '').toUpperCase() === pan) return res.status(400).json({ success: false, message: 'PAN Card number already registered.' });
      }

      const challenge = createOtpChallenge('SIGNUP', `${email}|${mobile}`);
      if (challenge.cooldown) {
        return res.status(429).json({ success: false, message: `Please wait ${challenge.waitSec}s before requesting another OTP.` });
      }
      const delivery = await deliverOtp({ email, mobile, otp: challenge.otp, purpose: 'SIGNUP' });
      return res.json({
        success: true,
        message: `6-digit verification OTP sent to ${email} and +91-${mobile}.`,
        deliveryMode: delivery.liveDelivered ? 'LIVE' : 'SIMULATED',
        ...(!delivery.liveDelivered && !IS_PRODUCTION ? { demoOtp: challenge.otp } : {})
      });
    }

    // LOGIN OTP
    const parsed = parseLoginIdentifier(req.body.email);
    const password = String(req.body.password || '');
    if (!parsed.valid) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid email address or a valid 10-digit Indian mobile number (starting with 6-9).'
      });
    }
    if (!password) {
      return res.status(400).json({ success: false, message: 'Password is required.' });
    }

    let targetEmail = null;
    let targetMobile = null;

    if (isAdminIdentifier(parsed.value)) {
      if (!bcrypt.compareSync(password, ADMIN_ACCOUNT.password)) {
        return res.status(401).json({ success: false, message: 'Invalid admin password.' });
      }
      targetEmail = ADMIN_ACCOUNT.email;
      targetMobile = ADMIN_ACCOUNT.mobile;
    } else {
      const user = await findRegisteredUserByIdentifier(parsed.type, parsed.value);
      if (!user) {
        return res.status(401).json({ success: false, message: 'Account not found. Please create an account first before logging in.' });
      }
      if (!bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({ success: false, message: 'Invalid password.' });
      }
      targetEmail = user.email;
      targetMobile = user.mobile;
    }

    const challenge = createOtpChallenge('LOGIN', parsed.value);
    if (challenge.cooldown) {
      return res.status(429).json({ success: false, message: `Please wait ${challenge.waitSec}s before requesting another OTP.` });
    }
    const delivery = await deliverOtp({ email: targetEmail, mobile: targetMobile, otp: challenge.otp, purpose: 'LOGIN' });
    const maskedTarget = parsed.type === 'email' ? parsed.value : `+91-${parsed.value}`;
    const channelNote = delivery.liveDelivered ? ` via ${delivery.channel}` : '';
    return res.json({
      success: true,
      message: `6-digit login OTP sent${channelNote} (${maskedTarget}).`,
      deliveryMode: delivery.liveDelivered ? 'LIVE' : 'SIMULATED',
      ...(!delivery.liveDelivered && !IS_PRODUCTION ? { demoOtp: challenge.otp } : {})
    });
  } catch (err) {
    console.error('Send OTP Error:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate OTP.' });
  }
});

// === AUTH ENDPOINTS ===
app.post('/api/auth/signup', async (req, res) => {
  const firstname = String(req.body.firstname || '').trim();
  const lastname = String(req.body.lastname || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const mobile_number = normalizeIndianMobile(req.body.mobile_number);
  const pan_number = String(req.body.pan_number || '').trim().toUpperCase();
  const address = String(req.body.address || '').trim();
  const password = String(req.body.password || '');
  const confirm_password = String(req.body.confirm_password || '');
  const otp = String(req.body.otp || '').trim();

  if (!firstname || !lastname || !req.body.email || !req.body.mobile_number || !pan_number || !address || !password) {
    return res.status(400).json({ success: false, message: "All registration fields are required" });
  }

  if (!isValidEmail(email)) {
    return res.status(400).json({ success: false, message: "Please enter a valid email address" });
  }

  if (!mobile_number) {
    return res.status(400).json({ success: false, message: "Please enter a valid 10-digit Indian mobile number (starting with 6-9)" });
  }

  if (!isValidPan(pan_number)) {
    return res.status(400).json({ success: false, message: "Please enter a valid 10-character PAN (e.g. ABCDE1234F)" });
  }

  if (password !== confirm_password) {
    return res.status(400).json({ success: false, message: "Passwords do not match" });
  }

  if (password.length < 6) {
    return res.status(400).json({ success: false, message: "Password must be at least 6 characters long" });
  }

  const otpCheck = verifyOtpChallenge('SIGNUP', `${email}|${mobile_number}`, otp);
  if (!otpCheck.ok) {
    return res.status(400).json({ success: false, message: otpCheck.message });
  }

  try {
    // Prevent anyone from registering with the reserved Admin ID, mobile, or PAN
    if (
      isAdminIdentifier(email) ||
      isAdminIdentifier(mobile_number) ||
      pan_number === ADMIN_ACCOUNT.pan
    ) {
      return res.status(403).json({ success: false, message: "This account identifier is reserved for platform administration." });
    }

    // Check duplicates in MySQL and in-memory store
    let existingUser = null;
    try {
      const [existing] = await db.query(
        "SELECT email, mobile_number, PANCARD_number FROM users WHERE LOWER(email)=? OR mobile_number=? OR UPPER(PANCARD_number)=?", 
        [email, mobile_number, pan_number]
      );
      if (existing.length > 0) {
        existingUser = existing[0];
      }
    } catch (dbErr) {
      console.warn("MySQL duplicate check failed, checking in-memory store:", dbErr.message);
    }

    if (!existingUser) {
      existingUser = IN_MEMORY_USERS.find(u =>
        String(u.email || '').toLowerCase() === email ||
        String(u.mobile || '') === mobile_number ||
        String(u.pan || '').toUpperCase() === pan_number
      );
    }

    if (existingUser) {
      if (String(existingUser.email || '').toLowerCase() === email) return res.status(400).json({ success: false, message: "Email already registered" });
      if (String(existingUser.mobile_number || existingUser.mobile || '') === mobile_number) return res.status(400).json({ success: false, message: "Mobile number already registered" });
      if (String(existingUser.PANCARD_number || existingUser.pan || '').toUpperCase() === pan_number) return res.status(400).json({ success: false, message: "PAN Card number already registered" });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const welcomeBalance = 100000.00; // ₹1,00,000 welcome virtual cash
    let userId = Math.floor(1000 + Math.random() * 9000);

    try {
      const [insertResult] = await db.query(
        "INSERT INTO users (firstname, lastname, address, email, password, mobile_number, PANCARD_number, available_balance) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [firstname, lastname, address, email, hashedPassword, mobile_number, pan_number, welcomeBalance]
      );
      userId = insertResult.insertId;

      // Insert welcome transaction
      await db.query(
        "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
        [welcomeBalance, `DEP_${Math.floor(10000 + Math.random() * 90000)}`, "Welcome Wallet Fund Bonus", userId]
      );
    } catch (dbErr) {
      console.warn("MySQL database insert failed, storing user in-memory:", dbErr.message);
    }

    // Also register in-memory session record so portfolio/admin reflect the newly created user immediately
    const sessionUser = getUserSessionData(userId);
    sessionUser.firstname = firstname;
    sessionUser.lastname = lastname;
    sessionUser.email = email;
    sessionUser.role = 'user';
    sessionUser.password = hashedPassword;
    sessionUser.mobile = mobile_number;
    sessionUser.pan = pan_number;
    sessionUser.address = address;
    sessionUser.availableBalance = welcomeBalance;

    const token = jwt.sign({ id: userId, email: email, name: `${firstname} ${lastname}`, role: 'user' }, JWT_SECRET, { expiresIn: '7d' });

    return res.json({
      success: true,
      token,
      user: {
        id: userId,
        firstname,
        lastname,
        name: `${firstname} ${lastname}`,
        email,
        role: 'user',
        mobile: mobile_number,
        pan: pan_number,
        address,
        kycStatus: "VERIFIED",
        availableBalance: welcomeBalance
      }
    });
  } catch (err) {
    console.error("Signup Error:", err);
    return res.status(500).json({ success: false, message: "Signup failed due to internal error." });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password, otp } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "Email/Mobile and password are required" });
  }

  const parsedIdentifier = parseLoginIdentifier(email);
  if (!parsedIdentifier.valid) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid email address or a valid 10-digit Indian mobile number (starting with 6-9)."
    });
  }

  try {
    const loginIdentifier = parsedIdentifier.value;

    // Exclusive Admin Login Path (cannot be bypassed by sandbox auto-creation)
    if (isAdminIdentifier(loginIdentifier)) {
      if (!bcrypt.compareSync(password, ADMIN_ACCOUNT.password)) {
        return res.status(401).json({ success: false, message: "Invalid admin password" });
      }
      const otpCheck = verifyOtpChallenge('LOGIN', loginIdentifier, otp);
      if (!otpCheck.ok) {
        return res.status(401).json({ success: false, message: otpCheck.message });
      }
      const adminSession = getUserSessionData(ADMIN_ACCOUNT.id);
      const token = jwt.sign(
        {
          id: ADMIN_ACCOUNT.id,
          email: ADMIN_ACCOUNT.email,
          name: `${ADMIN_ACCOUNT.firstname} ${ADMIN_ACCOUNT.lastname}`,
          role: 'admin'
        },
        JWT_SECRET,
        { expiresIn: '7d' }
      );
      return res.json({
        success: true,
        token,
        user: {
          id: ADMIN_ACCOUNT.id,
          firstname: ADMIN_ACCOUNT.firstname,
          lastname: ADMIN_ACCOUNT.lastname,
          name: `${ADMIN_ACCOUNT.firstname} ${ADMIN_ACCOUNT.lastname}`,
          email: ADMIN_ACCOUNT.email,
          role: 'admin',
          mobile: ADMIN_ACCOUNT.mobile,
          pan: ADMIN_ACCOUNT.pan,
          address: ADMIN_ACCOUNT.address,
          kycStatus: "VERIFIED",
          availableBalance: adminSession.availableBalance
        }
      });
    }

    const user = await findRegisteredUserByIdentifier(parsedIdentifier.type, loginIdentifier);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Account not found. Please create an account first before logging in."
      });
    }

    if (!bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ success: false, message: "Invalid password" });
    }

    const otpCheck = verifyOtpChallenge('LOGIN', loginIdentifier, otp);
    if (!otpCheck.ok) {
      return res.status(401).json({ success: false, message: otpCheck.message });
    }

    const userRole = 'user';
    const token = jwt.sign(
      { id: user.id, email: user.email, name: `${user.firstname} ${user.lastname}`, role: userRole },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        firstname: user.firstname,
        lastname: user.lastname,
        name: `${user.firstname} ${user.lastname}`,
        email: user.email,
        role: userRole,
        mobile: user.mobile,
        pan: user.pan,
        address: user.address,
        kycStatus: "VERIFIED",
        availableBalance: user.availableBalance
      }
    });
  } catch (err) {
    console.error("Login Error:", err);
    return res.status(500).json({ success: false, message: "Login failed due to internal error." });
  }
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  const isAdmin =
    String(req.user?.role || '').toLowerCase() === 'admin' &&
    String(req.user?.email || '').trim().toLowerCase() === ADMIN_ACCOUNT.email;
  res.json({
    success: true,
    user: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      role: isAdmin ? 'admin' : 'user'
    }
  });
});

app.post('/api/auth/logout', authenticateToken, (req, res) => {
  revokeToken(req.token, req.user?.exp);
  logAuditEvent({
    userId: req.user?.id,
    action: 'USER_LOGOUT',
    entityType: 'AUTH',
    entityId: String(req.user?.id || ''),
    ipAddress: getClientIp(req)
  }).catch(() => {});
  res.json({ success: true, message: 'Logged out and session token revoked.' });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const parsed = parseLoginIdentifier(req.body?.email || req.body?.identifier);
  if (!parsed.valid) {
    return res.status(400).json({
      success: false,
      message: 'Enter a valid email address or 10-digit Indian mobile number.'
    });
  }
  try {
    if (isAdminIdentifier(parsed.value)) {
      return res.status(403).json({
        success: false,
        message: 'Admin password must be rotated via environment variables (ADMIN_PASSWORD).'
      });
    }
    const user = await findRegisteredUserByIdentifier(parsed.type, parsed.value);
    if (!user) {
      return res.json({
        success: true,
        message: 'If an account matches this identifier, a 6-digit reset OTP has been sent.'
      });
    }
    const challenge = createOtpChallenge('PASSWORD_RESET', parsed.value);
    if (challenge.cooldown) {
      return res.status(429).json({
        success: false,
        message: `Please wait ${challenge.waitSec}s before requesting another reset OTP.`
      });
    }
    const delivery = await deliverOtp({
      email: user.email,
      mobile: user.mobile,
      otp: challenge.otp,
      purpose: 'PASSWORD_RESET'
    });
    return res.json({
      success: true,
      message: 'If an account matches this identifier, a 6-digit reset OTP has been sent.',
      deliveryMode: delivery.liveDelivered ? 'LIVE' : 'SIMULATED',
      ...(!delivery.liveDelivered && !IS_PRODUCTION ? { demoOtp: challenge.otp } : {})
    });
  } catch (err) {
    logger.error('Forgot password error', { message: err?.message });
    return res.status(500).json({ success: false, message: 'Failed to process password reset request.' });
  }
});

app.post('/api/auth/reset-password', async (req, res) => {
  const parsed = parseLoginIdentifier(req.body?.email || req.body?.identifier);
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!parsed.valid) {
    return res.status(400).json({ success: false, message: 'Enter a valid email address or mobile number.' });
  }
  if (isAdminIdentifier(parsed.value)) {
    return res.status(403).json({ success: false, message: 'Admin password cannot be reset via API.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, message: 'New password must be at least 6 characters long.' });
  }
  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, message: 'Passwords do not match.' });
  }

  const otpCheck = verifyOtpChallenge('PASSWORD_RESET', parsed.value, otp);
  if (!otpCheck.ok) {
    return res.status(400).json({ success: false, message: otpCheck.message });
  }

  try {
    const user = await findRegisteredUserByIdentifier(parsed.type, parsed.value);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    const newHash = bcrypt.hashSync(newPassword, 10);
    user.password = newHash;
    try {
      await db.query('UPDATE users SET password = ? WHERE id = ?', [newHash, user.id]);
    } catch (dbErr) {
      logger.debug('Password reset DB update skipped (using in-memory)', { reason: dbErr.message });
    }
    logAuditEvent({
      userId: user.id,
      action: 'PASSWORD_RESET',
      entityType: 'AUTH',
      entityId: String(user.id),
      ipAddress: getClientIp(req)
    }).catch(() => {});
    return res.json({ success: true, message: 'Password updated successfully. You can now sign in with your new password.' });
  } catch (err) {
    logger.error('Reset password error', { message: err?.message });
    return res.status(500).json({ success: false, message: 'Failed to reset password.' });
  }
});

// Paper-trading sandbox reset for regular authenticated users
app.post('/api/portfolio/reset', authenticateToken, (req, res) => {
  const userId = parseInt(req.user.id, 10);
  if (isAdminUserId(userId)) {
    return res.status(400).json({ success: false, message: 'Use /api/admin/personal/reset for the admin sandbox.' });
  }
  const fresh = createDefaultSessionData(userId, 125000.00);
  const existing = getUserSessionData(userId);
  fresh.firstname = existing.firstname;
  fresh.lastname = existing.lastname;
  fresh.email = existing.email;
  fresh.password = existing.password;
  fresh.mobile = existing.mobile;
  fresh.pan = existing.pan;
  fresh.address = existing.address;
  const idx = IN_MEMORY_USERS.findIndex(u => u.id === userId);
  if (idx >= 0) IN_MEMORY_USERS[idx] = fresh;
  else IN_MEMORY_USERS.push(fresh);
  logAuditEvent({
    userId,
    action: 'PAPER_PORTFOLIO_RESET',
    entityType: 'PORTFOLIO',
    entityId: String(userId),
    ipAddress: getClientIp(req)
  }).catch(() => {});
  res.json({
    success: true,
    message: 'Paper trading portfolio reset to ₹1,25,000.',
    availableBalance: fresh.availableBalance
  });
});

// === INDICES ===
app.get('/api/indices', async (req, res) => {
  const indexMappings = [
    { label: "NIFTY 50", symbol: "^NSEI" },
    { label: "SENSEX", symbol: "^BSESN" },
    { label: "NIFTY BANK", symbol: "^NSEBANK" },
    { label: "USD/INR", symbol: "USDINR=X" },
    { label: "NIFTY IT", symbol: "^CNXIT" },
    { label: "India VIX", symbol: "^INDIAVIX" }
  ];
  
  const results = [];
  const status = getMarketStatus();

  for (const idx of indexMappings) {
    const data = await fetchYahooPrice(idx.symbol);
    if (data) {
      results.push({
        symbol: idx.label,
        exchange: idx.symbol.includes('BSESN') ? 'BSE' : 'NSE',
        price: data.price,
        change: data.change,
        changePercent: data.changePercent,
        high: data.high,
        low: data.low,
        status: data.change >= 0 ? "positive" : "negative",
        marketStatus: status.statusText
      });
    } else {
      // simulated fallback
      const local = findMarketIndex(idx.label);
      results.push({
        symbol: idx.label,
        exchange: local ? local.exchange : (idx.label === "SENSEX" ? "BSE" : "NSE"),
        price: local ? local.price : 18000.00,
        change: local ? local.change : 100.00,
        changePercent: local ? local.changePercent : 0.55,
        high: local ? local.high : 18100.00,
        low: local ? local.low : 17900.00,
        status: local ? local.status : "positive",
        marketStatus: status.statusText
      });
    }
  }

  res.json({ success: true, marketStatus: status, data: results });
});

// === STOCKS DATABASE & SEARCH ===
app.get('/api/stocks', async (req, res) => {
  const stocks = [];
  
  for (const localStock of STOCKS_DATABASE) {
    const cached = livePricesCache[localStock.symbol];
    if (cached) {
      stocks.push({
        ...localStock,
        price: cached.price,
        change: cached.change,
        changePercent: cached.changePercent,
        high: cached.high,
        low: cached.low,
        open: cached.open,
        volume: cached.volume
      });
    } else {
      stocks.push(localStock);
    }
  }

  res.json({ success: true, data: stocks });
});

const mergeStockWithCache = (stock) => {
  const cached = livePricesCache[stock.symbol];
  if (!cached) return stock;
  return {
    ...stock,
    price: cached.price,
    change: cached.change,
    changePercent: cached.changePercent,
    high: cached.high,
    low: cached.low,
    open: cached.open,
    prevClose: cached.prevClose,
    volume: cached.volume
  };
};

// Full A-Z paginated directory across all NSE + BSE listed companies
app.get('/api/stocks/directory', async (req, res) => {
  const letter = (req.query.letter || 'ALL').toUpperCase().trim();
  const query = (req.query.q || '').toLowerCase().trim();
  const exchange = (req.query.exchange || 'ALL').toUpperCase().trim();
  const sector = (req.query.sector || 'ALL').trim();
  const performance = (req.query.performance || 'ALL').toUpperCase().trim();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
  const shouldEnrich = req.query.enrich !== '0';

  const matchesLetter = (sym) => {
    if (letter === 'ALL') return true;
    const ch = (sym || '').charAt(0).toUpperCase();
    if (letter === '0-9') return ch >= '0' && ch <= '9';
    return ch === letter;
  };

  let list = ALL_STOCKS_DIRECTORY.map(mergeStockWithCache).filter((s) => {
    const disp = s.displaySymbol || s.symbol;
    if (!matchesLetter(disp)) return false;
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
      if (sector === 'IT' && !(/\bit\b|information technology|software/i.test(norm))) return false;
      else if (sector === 'Banking' && !(norm.includes('financial') || norm.includes('banking'))) return false;
      else if (sector === 'Pharma' && !(norm.includes('pharma') || norm.includes('health'))) return false;
      else if (sector === 'Metals' && !(norm.includes('metal') || norm.includes('mining'))) return false;
      else if (!['IT', 'Banking', 'Pharma', 'Metals'].includes(sector) && !norm.includes(sector.toLowerCase())) return false;
    }
    if (performance === 'GAINERS') {
      if (s.price === null || s.change < 0) return false;
    } else if (performance === 'LOSERS') {
      if (s.price === null || s.change >= 0) return false;
    }
    return true;
  });

  // Sort exact/prefix query matches first when searching, otherwise keep curated stocks first on ALL or A-Z alphabetical
  if (query) {
    list.sort((a, b) => {
      const aSym = (a.displaySymbol || a.symbol).toLowerCase();
      const bSym = (b.displaySymbol || b.symbol).toLowerCase();
      const aScore = aSym === query ? 0 : aSym.startsWith(query) ? 1 : a.name.toLowerCase().startsWith(query) ? 2 : 3;
      const bScore = bSym === query ? 0 : bSym.startsWith(query) ? 1 : b.name.toLowerCase().startsWith(query) ? 2 : 3;
      if (aScore !== bScore) return aScore - bScore;
      return aSym.localeCompare(bSym) || (a.exchange || '').localeCompare(b.exchange || '');
    });
  } else if (letter === 'ALL' && sector === 'ALL' && performance === 'ALL') {
    list.sort((a, b) => {
      const aRich = !a.isMasterEntry ? 0 : 1;
      const bRich = !b.isMasterEntry ? 0 : 1;
      if (aRich !== bRich) return aRich - bRich;
      const aDisp = a.displaySymbol || a.symbol;
      const bDisp = b.displaySymbol || b.symbol;
      return aDisp.localeCompare(bDisp) || (a.exchange || '').localeCompare(b.exchange || '');
    });
  }

  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * limit;
  const pageItems = list.slice(startIdx, startIdx + limit);

  // Lazy-enrich up to 12 visible items per page that don't have a live/cached price yet
  if (shouldEnrich) {
    const toFetch = pageItems.filter(s => s.price === null || s.price === undefined).slice(0, 12);
    if (toFetch.length > 0) {
      await Promise.allSettled(toFetch.map(s => fetchYahooPrice(s.symbol)));
    }
  }

  const enrichedPage = pageItems.map(mergeStockWithCache);

  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json({
    success: true,
    total,
    masterTotal: ALL_STOCKS_DIRECTORY.length,
    page: safePage,
    limit,
    totalPages,
    data: enrichedPage
  });
});

app.get('/api/stocks/search', async (req, res) => {
  const query = (req.query.q || '').toLowerCase().trim();
  if (!query) {
    return res.json({ success: true, data: STOCKS_DATABASE.slice(0, 15).map(mergeStockWithCache) });
  }
  
  // Search across ALL 7,900+ A-Z NSE + BSE stocks
  const filtered = ALL_STOCKS_DIRECTORY.filter(stock => {
    const disp = (stock.displaySymbol || stock.symbol).toLowerCase();
    return (
      stock.symbol.toLowerCase().includes(query) ||
      disp.includes(query) ||
      stock.name.toLowerCase().includes(query) ||
      (stock.scripCode && stock.scripCode.toLowerCase().includes(query)) ||
      (stock.sector || '').toLowerCase().includes(query)
    );
  });

  // Rank exact symbol match -> symbol prefix -> name prefix -> substring (NSE before BSE on ties)
  filtered.sort((a, b) => {
    const aSym = (a.displaySymbol || a.symbol).toLowerCase();
    const bSym = (b.displaySymbol || b.symbol).toLowerCase();
    const aScore = aSym === query ? 0 : aSym.startsWith(query) ? 1 : a.name.toLowerCase().startsWith(query) ? 2 : 3;
    const bScore = bSym === query ? 0 : bSym.startsWith(query) ? 1 : b.name.toLowerCase().startsWith(query) ? 2 : 3;
    if (aScore !== bScore) return aScore - bScore;
    return aSym.localeCompare(bSym) || (a.exchange || '').localeCompare(b.exchange || '');
  });

  const topMatches = filtered.slice(0, 20);
  // Enrich top 8 uncached search matches with live prices in parallel
  const uncachedTop = topMatches.filter(s => !livePricesCache[s.symbol] && (s.price === null || s.price === undefined)).slice(0, 8);
  if (uncachedTop.length > 0) {
    await Promise.allSettled(uncachedTop.map(s => fetchYahooPrice(s.symbol)));
  }

  const finalData = topMatches.map(mergeStockWithCache);

  // If query does not match any local/master stocks, do a live search on Yahoo Finance
  if (finalData.length === 0 && query.length > 1) {
    try {
      const yahooSearchUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}`;
      const yahooRes = await fetch(yahooSearchUrl, {
        signal: AbortSignal.timeout(3500),
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      const json = await yahooRes.json();
      if (json && json.quotes) {
        const yahooQuotes = json.quotes
          .filter(q => q.symbol && (q.symbol.endsWith('.NS') || q.symbol.endsWith('.BO') || q.quoteType === 'EQUITY'))
          .slice(0, 8)
          .map(q => ({
            symbol: q.symbol.endsWith('.BO') ? q.symbol : q.symbol.replace('.NS', ''),
            displaySymbol: q.symbol.replace('.NS', '').replace('.BO', ''),
            name: q.shortname || q.longname || q.symbol,
            exchange: q.symbol.endsWith('.BO') || q.exchange === 'BSE' ? 'BSE' : 'NSE',
            sector: 'Equity / Stock',
            price: null,
            change: 0,
            changePercent: 0
          }));
        
        await Promise.allSettled(
          yahooQuotes.map(async (q) => {
            const priceInfo = await fetchYahooPrice(q.symbol);
            if (priceInfo) {
              q.price = priceInfo.price;
              q.change = priceInfo.change;
              q.changePercent = priceInfo.changePercent;
            }
          })
        );
        return res.json({ success: true, data: yahooQuotes });
      }
    } catch (err) {
      console.warn("Yahoo search query failed:", err.message);
    }
  }

  res.json({ success: true, data: finalData });
});

app.get('/api/stocks/quote', async (req, res) => {
  const symbol = (req.query.symbol || '').toUpperCase().trim();
  if (!symbol) {
    return res.status(400).json({ success: false, message: "Symbol query parameter is required" });
  }

  // Try fetching live price
  const livePrice = await fetchYahooPrice(symbol);
  
  // Find fundamental card profile matching the symbol
  const localProfile = ALL_STOCKS_MAP.get(symbol) || (!symbol.includes('.') ? ALL_STOCKS_MAP.get(`${symbol}.BO`) : null);
  
  if (!livePrice && !localProfile) {
    return res.status(404).json({ success: false, message: "Stock not found" });
  }

  const quote = {
    symbol,
    price: livePrice ? livePrice.price : (localProfile ? (localProfile.price || 0) : 0),
    change: livePrice ? livePrice.change : (localProfile ? (localProfile.change || 0) : 0),
    changePercent: livePrice ? livePrice.changePercent : (localProfile ? (localProfile.changePercent || 0) : 0),
    prevClose: livePrice ? livePrice.prevClose : (localProfile ? (localProfile.prevClose || 0) : 0),
    open: livePrice ? livePrice.open : (localProfile ? (localProfile.open || 0) : 0),
    high: livePrice ? livePrice.high : (localProfile ? (localProfile.high || 0) : 0),
    low: livePrice ? livePrice.low : (localProfile ? (localProfile.low || 0) : 0),
    volume: livePrice ? livePrice.volume : (localProfile ? (localProfile.volume || 0) : 0),
    lastUpdated: livePrice ? livePrice.lastUpdated : new Date().toISOString()
  };

  res.json({ success: true, data: quote });
});

app.get('/api/stocks/:symbol', async (req, res) => {
  const symbol = decodeURIComponent(req.params.symbol).toUpperCase().trim();
  
  // Try fetching live price
  const livePrice = await fetchYahooPrice(symbol);
  
  // Find profile matching the symbol (rich local equity, NSE/BSE master, or market index)
  const richProfile = STOCKS_DATABASE.find(s => s.symbol === symbol);
  const masterProfile = !richProfile
    ? (ALL_STOCKS_MAP.get(symbol) || (!symbol.includes('.') ? ALL_STOCKS_MAP.get(`${symbol}.BO`) : null))
    : null;
  const localIndex = !richProfile && !masterProfile ? findMarketIndex(symbol) : null;
  const isIndex = Boolean(localIndex || INDEX_TICKER_MAP[symbol] || symbol.startsWith('^') || symbol.includes('='));
  const baseSource = richProfile || masterProfile || localIndex;
  
  if (!livePrice && !baseSource) {
    return res.status(404).json({ success: false, message: "Stock not found" });
  }

  const refPrice = livePrice ? livePrice.price : (baseSource && baseSource.price ? baseSource.price : 100);
  const indexDefaults = {
    symbol: baseSource ? baseSource.symbol : symbol,
    displaySymbol: baseSource ? (baseSource.displaySymbol || baseSource.symbol) : symbol,
    name: baseSource ? baseSource.name : symbol,
    sector: symbol === 'USD/INR' ? "Currency Pair" : "Market Index",
    industry: symbol === 'USD/INR' ? "Forex / Spot Rate" : "Benchmark & Market Indicator",
    marketCap: "Index Benchmark",
    peRatio: "—",
    pbRatio: "—",
    eps: "—",
    divYield: "—",
    fiftyTwoHigh: parseFloat((refPrice * 1.12).toFixed(2)),
    fiftyTwoLow: parseFloat((refPrice * 0.88).toFixed(2)),
    bookValue: "—",
    roe: "—",
    roce: "—",
    faceValue: "—",
    isIndex: true
  };

  const isBse = (masterProfile && masterProfile.exchange === 'BSE') || symbol.endsWith('.BO');
  const equityDefaults = {
    symbol,
    displaySymbol: masterProfile ? (masterProfile.displaySymbol || symbol.replace(/\.BO$/, '')) : symbol.replace(/\.BO$/, ''),
    name: masterProfile ? masterProfile.name : `${symbol.replace(/\.BO$/, '')} Ltd`,
    sector: masterProfile ? masterProfile.sector : (isBse ? "BSE Listed Equity" : "NSE Listed Equity"),
    industry: masterProfile ? masterProfile.industry : "Mainboard Equity",
    marketCap: masterProfile ? masterProfile.marketCap : (isBse ? "BSE Listed" : "NSE Listed"),
    peRatio: "—",
    pbRatio: "—",
    eps: "—",
    divYield: "—",
    fiftyTwoHigh: parseFloat((refPrice * 1.2).toFixed(2)),
    fiftyTwoLow: parseFloat((refPrice * 0.8).toFixed(2)),
    bookValue: "—",
    roe: "—",
    roce: "—",
    faceValue: masterProfile ? masterProfile.faceValue : "₹10",
    circuitUpper: parseFloat((refPrice * 1.1).toFixed(2)),
    circuitLower: parseFloat((refPrice * 0.9).toFixed(2)),
    deliveryPercent: "—",
    orderBook: {
      bids: [{ price: parseFloat((refPrice - 0.5).toFixed(2)), qty: 1200 }],
      asks: [{ price: parseFloat((refPrice + 0.5).toFixed(2)), qty: 1500 }]
    }
  };

  // Merge fundamental data with live price details
  const finalProfile = {
    ...(richProfile || (isIndex ? indexDefaults : equityDefaults)),
    isIndex,
    price: livePrice ? livePrice.price : (baseSource && baseSource.price !== null ? baseSource.price : refPrice),
    change: livePrice ? livePrice.change : (baseSource ? (baseSource.change || 0) : 0),
    changePercent: livePrice ? livePrice.changePercent : (baseSource ? (baseSource.changePercent || 0) : 0),
    prevClose: livePrice ? livePrice.prevClose : (baseSource && baseSource.prevClose ? baseSource.prevClose : parseFloat((refPrice - (baseSource ? (baseSource.change || 0) : 0)).toFixed(2))),
    open: livePrice ? livePrice.open : (baseSource && baseSource.open ? baseSource.open : refPrice),
    high: livePrice ? livePrice.high : (baseSource && baseSource.high ? baseSource.high : refPrice),
    low: livePrice ? livePrice.low : (baseSource && baseSource.low ? baseSource.low : refPrice),
    fiftyTwoHigh: livePrice?.fiftyTwoHigh || Math.max(refPrice, (richProfile?.fiftyTwoHigh || equityDefaults.fiftyTwoHigh || refPrice)),
    fiftyTwoLow: livePrice?.fiftyTwoLow || Math.min(refPrice, (richProfile?.fiftyTwoLow || equityDefaults.fiftyTwoLow || refPrice)),
    volume: livePrice ? livePrice.volume.toLocaleString('en-IN') : (richProfile ? richProfile.volume : "—"),
    exchange: localIndex ? localIndex.exchange : (baseSource && baseSource.exchange ? baseSource.exchange : (isBse ? 'BSE' : (livePrice ? livePrice.exchange : 'NSE')))
  };

  res.json({ success: true, data: finalProfile });
});

app.get('/api/stocks/:symbol/chart', async (req, res) => {
  const symbol = decodeURIComponent(req.params.symbol).toUpperCase().trim();
  const timeframe = req.query.timeframe || '1D';
  const cleaned = cleanTickerSymbol(symbol);

  // Timeframe configurations
  let range = '1d';
  let interval = '5m';

  switch (timeframe) {
    case '5D': range = '5d'; interval = '15m'; break;
    case '1M': range = '1mo'; interval = '1d'; break;
    case '3M': range = '3mo'; interval = '1d'; break;
    case '6M': range = '6mo'; interval = '1d'; break;
    case '1Y': range = '1y'; interval = '1d'; break;
    case '5Y': range = '5y'; interval = '1wk'; break;
    case 'ALL': range = 'max'; interval = '1mo'; break;
    default: range = '1d'; interval = '5m';
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleaned)}?range=${range}&interval=${interval}`;

  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    const json = await response.json();
    if (json && json.chart && json.chart.result && json.chart.result[0]) {
      const resData = json.chart.result[0];
      const timestamps = resData.timestamp || [];
      const quote = resData.indicators.quote[0] || {};
      
      const candles = timestamps.map((ts, index) => {
        const openVal = quote.open[index];
        const highVal = quote.high[index];
        const lowVal = quote.low[index];
        const closeVal = quote.close[index];
        const volVal = quote.volume[index] || 0;

        // Skip missing candles
        if (closeVal === null || closeVal === undefined) return null;

        return {
          time: new Date(ts * 1000).toISOString(),
          open: parseFloat(openVal ? openVal.toFixed(2) : closeVal.toFixed(2)),
          high: parseFloat(highVal ? highVal.toFixed(2) : closeVal.toFixed(2)),
          low: parseFloat(lowVal ? lowVal.toFixed(2) : closeVal.toFixed(2)),
          close: parseFloat(closeVal.toFixed(2)),
          volume: Math.floor(volVal)
        };
      }).filter(c => c !== null);

      if (candles.length > 0) {
        return res.json({ success: true, symbol, timeframe, data: candles });
      }
    }
  } catch (err) {
    console.warn(`Chart fetch failed for ${symbol}:`, err.message);
  }

  // Local fallback data generator if Yahoo is down/blocked
  // Ensure we generate some nice mock candlesticks
  const points = timeframe === '1D' ? 40 : 30;
  const candles = [];
  let basePrice = 250;
  const cached = livePricesCache[symbol];
  const localStock = STOCKS_DATABASE.find(s => s.symbol === symbol);
  const localIndex = !localStock ? findMarketIndex(symbol) : null;
  if (cached && cached.price) basePrice = cached.price;
  else if (localStock) basePrice = localStock.price;
  else if (localIndex) basePrice = localIndex.price;

  let currentPrice = basePrice * 0.97;
  const now = Date.now();
  for (let i = points; i >= 0; i--) {
    const timestamp = new Date(now - i * 15 * 60 * 1000).toISOString();
    const open = currentPrice;
    const change = (Math.random() - 0.48) * (basePrice * 0.015);
    const close = Math.max(0.01, open + change);
    const high = Math.max(open, close) + Math.random() * (basePrice * 0.005);
    const low = Math.max(0.01, Math.min(open, close) - Math.random() * (basePrice * 0.005));
    
    candles.push({
      time: timestamp,
      open: parseFloat(open.toFixed(2)),
      high: parseFloat(high.toFixed(2)),
      low: parseFloat(low.toFixed(2)),
      close: parseFloat(close.toFixed(2)),
      volume: Math.floor(5000 + Math.random() * 20000)
    });
    currentPrice = close;
  }

  res.json({ success: true, symbol, timeframe, data: candles });
});

// === ESTIMATE CHARGES ===
app.post('/api/orders/estimate', (req, res) => {
  const { type, qty, price } = req.body;
  const numQty = parseFloat(qty) || 1;
  const numPrice = parseFloat(price) || 100;
  const charges = calculateTradeCharges(type || "BUY", numQty, numPrice);
  res.json({ success: true, charges });
});

// === PORTFOLIO & HOLDINGS ===
const buildSessionPortfolioPayload = async (userId) => {
  const user = getUserSessionData(userId);
  const holdings = [];
  let totalInvestment = 0;
  let currentPortfolioValue = 0;
  let todaysProfit = 0;

  for (const h of user.holdings) {
    const hSym = getHoldingSymbol(h);
    const hAvg = getHoldingAvgPrice(h);
    const liveData = await fetchYahooPrice(hSym);
    const currentPrice = liveData ? liveData.price : hAvg;
    const dayChange = liveData ? liveData.change : 0;

    const qty = parseInt(h.qty, 10) || 0;
    const investmentValue = parseFloat(h.investmentValue ?? (qty * hAvg)) || 0;
    const currentValue = qty * currentPrice;
    const pnl = currentValue - investmentValue;
    const pnlPercent = investmentValue > 0 ? (pnl / investmentValue) * 100 : 0;

    totalInvestment += investmentValue;
    currentPortfolioValue += currentValue;
    todaysProfit += qty * dayChange;

    holdings.push({
      symbol: hSym,
      name: liveData ? liveData.symbol + " Ltd" : hSym + " Equity",
      qty,
      avgPrice: parseFloat(hAvg.toFixed(2)),
      currentPrice: parseFloat(currentPrice.toFixed(2)),
      investmentValue: parseFloat(investmentValue.toFixed(2)),
      currentValue: parseFloat(currentValue.toFixed(2)),
      pnl: parseFloat(pnl.toFixed(2)),
      pnlPercent: parseFloat(pnlPercent.toFixed(2)),
      dayChange: parseFloat(dayChange.toFixed(2)),
      exchange: liveData ? liveData.exchange : (hSym.endsWith('.BO') ? 'BSE' : 'NSE')
    });
  }

  const totalProfit = currentPortfolioValue - totalInvestment;
  const totalProfitPercent = totalInvestment > 0 ? (totalProfit / totalInvestment) * 100 : 0;
  const todaysProfitPercent = (currentPortfolioValue - todaysProfit) > 0
    ? (todaysProfit / (currentPortfolioValue - todaysProfit)) * 100
    : 0;

  return {
    profile: {
      name: `${user.firstname} ${user.lastname}`,
      email: user.email,
      pan: user.pan,
      kycStatus: "VERIFIED",
      availableBalance: parseFloat(user.availableBalance.toFixed(2)),
      totalInvestment: parseFloat(totalInvestment.toFixed(2)),
      currentPortfolioValue: parseFloat(currentPortfolioValue.toFixed(2)),
      todaysProfit: parseFloat(todaysProfit.toFixed(2)),
      todaysProfitPercent: parseFloat(todaysProfitPercent.toFixed(2)),
      totalProfit: parseFloat(totalProfit.toFixed(2)),
      totalProfitPercent: parseFloat(totalProfitPercent.toFixed(2)),
      buyingPower: parseFloat((user.availableBalance * 2).toFixed(2))
    },
    holdings,
    orders: user.orders || []
  };
};

app.get('/api/portfolio', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  if (isAdminUserId(userId)) {
    const portfolio = await buildSessionPortfolioPayload(userId);
    return res.json({ success: true, portfolio });
  }
  try {
    // 1. Fetch user available balance
    const [userRow] = await db.query("SELECT available_balance FROM users WHERE id=?", [userId]);
    if (userRow.length === 0) return res.status(404).json({ success: false, message: "User not found" });
    
    const balance = parseFloat(userRow[0].available_balance);

    // 2. Fetch active stock details (holdings) grouped by ticker
    const [holdingsRows] = await db.query(
      `SELECT stock_name as symbol, SUM(qty) as qty, 
              SUM(purchase_price * qty) / SUM(qty) as avgPrice,
              SUM(purchase_price * qty) as investmentValue 
       FROM stock_details 
       WHERE user_id=? AND status=1 
       GROUP BY stock_name`,
      [userId]
    );

    let totalInvestment = 0;
    let currentPortfolioValue = 0;
    let todaysProfit = 0;

    const holdings = [];
    for (const row of holdingsRows) {
      const sym = row.symbol.replace('.NS', '').replace('.BO', '');
      const liveData = await fetchYahooPrice(sym);
      const currentPrice = liveData ? liveData.price : parseFloat(row.avgPrice);
      const dayChange = liveData ? liveData.change : 0;
      
      const qty = parseInt(row.qty, 10);
      const avgPrice = parseFloat(row.avgPrice);
      const investmentValue = parseFloat(row.investmentValue);
      const currentValue = qty * currentPrice;
      const pnl = currentValue - investmentValue;
      const pnlPercent = investmentValue > 0 ? (pnl / investmentValue) * 100 : 0;

      totalInvestment += investmentValue;
      currentPortfolioValue += currentValue;
      todaysProfit += qty * dayChange;

      holdings.push({
        symbol: sym,
        name: liveData ? liveData.symbol + " Ltd" : sym + " Equity",
        qty,
        avgPrice: parseFloat(avgPrice.toFixed(2)),
        currentPrice: parseFloat(currentPrice.toFixed(2)),
        investmentValue: parseFloat(investmentValue.toFixed(2)),
        currentValue: parseFloat(currentValue.toFixed(2)),
        pnl: parseFloat(pnl.toFixed(2)),
        pnlPercent: parseFloat(pnlPercent.toFixed(2)),
        dayChange: parseFloat(dayChange.toFixed(2)),
        exchange: liveData ? liveData.exchange : 'NSE'
      });
    }

    const totalProfit = currentPortfolioValue - totalInvestment;
    const totalProfitPercent = totalInvestment > 0 ? (totalProfit / totalInvestment) * 100 : 0;
    const todaysProfitPercent = (currentPortfolioValue - todaysProfit) > 0 
      ? (todaysProfit / (currentPortfolioValue - todaysProfit)) * 100 
      : 0;

    // 3. Fetch past executed orders
    const [ordersRows] = await db.query(
      "SELECT * FROM orders WHERE user_id=? ORDER BY time DESC LIMIT 20",
      [userId]
    );

    const orders = ordersRows.map(o => ({
      id: `ORD-${o.id}`,
      symbol: o.symbol.replace('.NS', '').replace('.BO', ''),
      exchange: o.exchange,
      type: o.type,
      orderCategory: o.order_category,
      qty: o.qty,
      price: parseFloat(o.price),
      status: o.status,
      time: o.time,
      executedPrice: o.executed_price ? parseFloat(o.executed_price) : null,
      charges: parseFloat(o.charges)
    }));

    res.json({
      success: true,
      portfolio: {
        profile: {
          name: req.user.name,
          email: req.user.email,
          pan: "XXXXXX123X", // Masked in response
          kycStatus: "VERIFIED",
          availableBalance: parseFloat(balance.toFixed(2)),
          totalInvestment: parseFloat(totalInvestment.toFixed(2)),
          currentPortfolioValue: parseFloat(currentPortfolioValue.toFixed(2)),
          todaysProfit: parseFloat(todaysProfit.toFixed(2)),
          todaysProfitPercent: parseFloat(todaysProfitPercent.toFixed(2)),
          totalProfit: parseFloat(totalProfit.toFixed(2)),
          totalProfitPercent: parseFloat(totalProfitPercent.toFixed(2)),
          buyingPower: parseFloat((balance * 2).toFixed(2)) // 2x leverage power
        },
        holdings,
        orders
      }
    });
  } catch (err) {
    console.warn("Portfolio Fetch DB Query failed, using in-memory fallbacks:", err.message);
    const portfolio = await buildSessionPortfolioPayload(userId);
    res.json({
      success: true,
      portfolio
    });
  }
});

// === ORDER EXECUTION ===
app.post('/api/orders/place', authenticateToken, orderRateLimiter, async (req, res) => {
  const userId = req.user.id;
  const { symbol, type, orderCategory, qty, price } = req.body;
  const normalizedType = String(type || '').toUpperCase().trim();
  const normalizedCategory = String(orderCategory || 'MARKET').toUpperCase().trim();

  if (!symbol || !['BUY', 'SELL'].includes(normalizedType) || qty === undefined || qty === null) {
    return res.status(400).json({ success: false, message: "Invalid order payload" });
  }

  const numQty = parsePositiveInteger(qty);
  if (!numQty) return res.status(400).json({ success: false, message: "Quantity must be a positive whole number" });

  const upperSymbol = String(symbol).toUpperCase().trim();
  const cleanedSymbol = cleanTickerSymbol(upperSymbol);
  
  // Retrieve execution price with fallbacks so all NSE/BSE equities execute smoothly
  let executionPrice = parseFloat(price);
  if (normalizedCategory === 'MARKET') {
    const liveInfo = await fetchYahooPrice(upperSymbol);
    if (liveInfo && liveInfo.price > 0) {
      executionPrice = liveInfo.price;
    } else {
      const localStock =
        STOCKS_DATABASE.find(s => s.symbol === upperSymbol) ||
        ALL_STOCKS_MAP.get(upperSymbol) ||
        ALL_STOCKS_MAP.get(`${upperSymbol}.BO`);
      if (localStock && localStock.price > 0) {
        executionPrice = localStock.price;
      }
    }
  }

  if (!Number.isFinite(executionPrice) || executionPrice <= 0) {
    return res.status(400).json({ success: false, message: "Unable to retrieve a valid execution price for this stock." });
  }

  const estimate = calculateTradeCharges(normalizedType, numQty, executionPrice);
  const totalAmountNeeded = estimate.estimatedTotalAmount;
  const orderExchange = cleanedSymbol.endsWith('.BO') ? 'BSE' : 'NSE';
  const bareSymbol = cleanedSymbol.replace(/\.NS$|\.BO$/i, '');

  if (normalizedType === 'SELL' && totalAmountNeeded <= 0) {
    return res.status(400).json({
      success: false,
      message: "Order value is too small to cover statutory charges. Increase quantity."
    });
  }

  const makeOrderError = (msg, status = 400) => {
    const err = new Error(msg);
    err.isOrderError = true;
    err.status = status;
    return err;
  };

  try {
    if (isAdminUserId(userId)) {
      throw new Error('Admin personal sandbox executes in isolated session store');
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();

      // Lock user for update
      const [userRows] = await connection.query("SELECT available_balance FROM users WHERE id=? FOR UPDATE", [userId]);
      if (!userRows || userRows.length === 0) {
        throw makeOrderError("User account not found.", 404);
      }
      const balance = parseFloat(userRows[0].available_balance);

      if (normalizedType === 'BUY') {
        if (balance < totalAmountNeeded) {
          throw makeOrderError("Insufficient funds in account wallet.", 400);
        }

        // Deduct balance
        await connection.query("UPDATE users SET available_balance = available_balance - ? WHERE id=?", [totalAmountNeeded, userId]);

        // Insert holding
        await connection.query(
          "INSERT INTO stock_details (stock_name, purchase_price, user_id, qty, status) VALUES (?, ?, ?, ?, 1)",
          [cleanedSymbol, executionPrice, userId, numQty]
        );

        // Log transaction
        await connection.query(
          "INSERT INTO users_transaction (debit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
          [totalAmountNeeded, `TXN_BUY_${Math.floor(100000 + Math.random() * 900000)}`, `Bought ${numQty} shares of ${upperSymbol}`, userId]
        );

      } else if (normalizedType === 'SELL') {
        // Match both exchange-suffixed and bare ticker symbols stored in DB
        const [holdings] = await connection.query(
          "SELECT SUM(qty) as total_qty FROM stock_details WHERE user_id=? AND (stock_name=? OR stock_name=?) AND status=1",
          [userId, cleanedSymbol, bareSymbol]
        );

        const ownedQty = parseInt(holdings[0].total_qty || 0, 10);
        if (ownedQty < numQty) {
          throw makeOrderError("Insufficient shares in portfolio holdings to sell.", 400);
        }

        // Credit net proceeds (turnover - statutory charges)
        await connection.query("UPDATE users SET available_balance = available_balance + ? WHERE id=?", [totalAmountNeeded, userId]);

        // FIFO reduction of holdings while preserving original purchase_price on partial lots
        let remainingToSell = numQty;
        const [holdingRows] = await connection.query(
          "SELECT id, qty, purchase_price FROM stock_details WHERE user_id=? AND (stock_name=? OR stock_name=?) AND status=1 ORDER BY purchase_date ASC, id ASC",
          [userId, cleanedSymbol, bareSymbol]
        );

        for (const row of holdingRows) {
          if (remainingToSell <= 0) break;

          const rowQty = row.qty;
          const originalBuyPrice = parseFloat(row.purchase_price) || executionPrice;
          if (rowQty <= remainingToSell) {
            await connection.query("UPDATE stock_details SET status=0, sell_price=? WHERE id=?", [executionPrice, row.id]);
            remainingToSell -= rowQty;
          } else {
            await connection.query("UPDATE stock_details SET qty = qty - ? WHERE id=?", [remainingToSell, row.id]);
            await connection.query(
              "INSERT INTO stock_details (stock_name, purchase_price, user_id, qty, sell_price, status) VALUES (?, ?, ?, ?, ?, 0)",
              [cleanedSymbol, originalBuyPrice, userId, remainingToSell, executionPrice]
            );
            remainingToSell = 0;
          }
        }

        // Log transaction
        await connection.query(
          "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
          [totalAmountNeeded, `TXN_SELL_${Math.floor(100000 + Math.random() * 900000)}`, `Sold ${numQty} shares of ${upperSymbol}`, userId]
        );
      }

      // Insert order log with true exchange & normalized enums
      const [orderInsert] = await connection.query(
        "INSERT INTO orders (user_id, symbol, exchange, type, order_category, qty, price, status, executed_price, charges) VALUES (?, ?, ?, ?, ?, ?, ?, 'EXECUTED', ?, ?)",
        [userId, cleanedSymbol, orderExchange, normalizedType, normalizedCategory, numQty, executionPrice, executionPrice, estimate.totalCharges]
      );

      await connection.commit();

      const [updatedUser] = await db.query("SELECT available_balance FROM users WHERE id=?", [userId]);
      logAuditEvent({
        userId,
        action: `ORDER_${normalizedType}`,
        entityType: 'ORDER',
        entityId: `ORD-${orderInsert.insertId}`,
        ipAddress: getClientIp(req),
        metadata: { symbol: cleanedSymbol, qty: numQty, price: executionPrice, charges: estimate.totalCharges }
      }).catch(() => {});
      return res.json({
        success: true,
        message: `Order Executed successfully: ${normalizedType} ${numQty} shares of ${upperSymbol} @ ₹${executionPrice.toFixed(2)}`,
        orderId: `ORD-${orderInsert.insertId}`,
        executedPrice: executionPrice,
        charges: estimate,
        updatedBalance: parseFloat(updatedUser[0].available_balance)
      });
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  } catch (err) {
    // NEVER fall through to in-memory paper store on real DB business/validation errors!
    if (err.isOrderError) {
      return res.status(err.status || 400).json({ success: false, message: err.message });
    }
    console.warn("Order execution DB transaction failed, executing in-memory fallback:", err.message);
    const user = getUserSessionData(userId);
    if (!Array.isArray(user.holdings)) user.holdings = [];

    if (normalizedType === 'BUY') {
      if (user.availableBalance < totalAmountNeeded) {
        return res.status(400).json({ success: false, message: "Insufficient funds in virtual account wallet." });
      }
      user.availableBalance = parseFloat((user.availableBalance - totalAmountNeeded).toFixed(2));

      const existingHolding = findUserHolding(user.holdings, cleanedSymbol);
      const investmentValue = numQty * executionPrice;
      if (existingHolding) {
        const prevQty = parseInt(existingHolding.qty, 10) || 0;
        const prevInv = getHoldingAvgPrice(existingHolding) * prevQty;
        const newQty = prevQty + numQty;
        const newAvg = parseFloat(((prevInv + investmentValue) / newQty).toFixed(2));
        existingHolding.qty = newQty;
        existingHolding.stock_name = getHoldingSymbol(existingHolding) || cleanedSymbol;
        existingHolding.symbol = existingHolding.stock_name;
        existingHolding.investmentValue = parseFloat((prevInv + investmentValue).toFixed(2));
        existingHolding.avgPrice = newAvg;
        existingHolding.purchase_price = newAvg;
      } else {
        user.holdings.push({
          stock_name: cleanedSymbol,
          symbol: cleanedSymbol,
          qty: numQty,
          avgPrice: executionPrice,
          purchase_price: executionPrice,
          investmentValue: parseFloat(investmentValue.toFixed(2)),
          status: 1
        });
      }

      user.transactions.unshift({
        id: `TXN_${Math.floor(10000 + Math.random() * 90000)}`,
        payment_date: new Date().toISOString(),
        payment_id: `TXN_${Math.floor(10000 + Math.random() * 90000)}`,
        description: `Bought ${numQty} shares of ${cleanedSymbol}`,
        status: "COMPLETED",
        debit: totalAmountNeeded,
        credit: 0
      });

    } else if (normalizedType === 'SELL') {
      const existingHolding = findUserHolding(user.holdings, cleanedSymbol);
      if (!existingHolding || existingHolding.qty < numQty) {
        return res.status(400).json({ success: false, message: "Insufficient shares in holdings to execute sell order." });
      }

      const avg = getHoldingAvgPrice(existingHolding);
      user.availableBalance = parseFloat((user.availableBalance + totalAmountNeeded).toFixed(2));
      existingHolding.qty -= numQty;
      existingHolding.avgPrice = avg;
      existingHolding.purchase_price = avg;
      existingHolding.investmentValue = parseFloat((existingHolding.qty * avg).toFixed(2));

      if (existingHolding.qty <= 0) {
        user.holdings = user.holdings.filter(h => h !== existingHolding);
      }

      user.transactions.unshift({
        id: `TXN_${Math.floor(10000 + Math.random() * 90000)}`,
        payment_date: new Date().toISOString(),
        payment_id: `TXN_${Math.floor(10000 + Math.random() * 90000)}`,
        description: `Sold ${numQty} shares of ${cleanedSymbol}`,
        status: "COMPLETED",
        debit: 0,
        credit: totalAmountNeeded
      });
    }

    const newOrderId = `ORD-${Math.floor(10000 + Math.random() * 90000)}`;
    if (!user.orders) user.orders = [];
    user.orders.unshift({
      id: newOrderId,
      time: new Date().toISOString(),
      symbol: cleanedSymbol,
      exchange: orderExchange,
      type: normalizedType,
      qty: numQty,
      price: executionPrice,
      charges: estimate.totalCharges,
      status: "EXECUTED",
      orderCategory: normalizedCategory
    });

    return res.json({
      success: true,
      message: `Order Executed successfully (Paper): ${normalizedType} ${numQty} shares of ${upperSymbol} @ ₹${executionPrice.toFixed(2)}`,
      orderId: newOrderId,
      executedPrice: executionPrice,
      charges: estimate,
      updatedBalance: parseFloat(user.availableBalance.toFixed(2))
    });
  }
});

// === WATCHLIST ENDPOINTS ===
app.get('/api/watchlist', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  try {
    if (isAdminUserId(userId)) {
      throw new Error('Admin personal watchlist uses isolated session store');
    }
    const [rows] = await db.query("SELECT symbol FROM watchlist WHERE user_id=?", [userId]);
    const symbols = rows.map(r => r.symbol);
    
    // Fetch live prices for watched symbols
    const results = [];
    for (const sym of symbols) {
      const data = await fetchYahooPrice(sym);
      if (data) {
        results.push(data);
      } else {
        const local = STOCKS_DATABASE.find(s => s.symbol === sym);
        if (local) {
          results.push(local);
        }
      }
    }

    res.json({ success: true, data: results });
  } catch (err) {
    console.warn("Failed to fetch watchlist from DB, using in-memory watchlist:", err.message);
    const user = getUserSessionData(userId);
    const symbols = user.watchlist || ["RELIANCE", "TCS", "INFY"];
    
    const results = [];
    for (const sym of symbols) {
      const data = await fetchYahooPrice(sym);
      if (data) {
        results.push(data);
      } else {
        const local = STOCKS_DATABASE.find(s => s.symbol === sym);
        if (local) {
          results.push(local);
        }
      }
    }
    res.json({ success: true, data: results });
  }
});

app.post('/api/watchlist', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const { symbol } = req.body;
  if (!symbol) return res.status(400).json({ success: false, message: "Symbol is required" });
  const symClean = symbol.toUpperCase().trim();

  try {
    if (isAdminUserId(userId)) {
      throw new Error('Admin personal watchlist uses isolated session store');
    }
    await db.query("INSERT IGNORE INTO watchlist (user_id, symbol) VALUES (?, ?)", [userId, symClean]);
    res.json({ success: true, message: `${symClean} added to watchlist` });
  } catch (err) {
    console.warn("Failed to add to DB watchlist, adding in-memory:", err.message);
    const user = getUserSessionData(userId);
    if (!user.watchlist) user.watchlist = [];
    if (!user.watchlist.includes(symClean)) {
      user.watchlist.push(symClean);
    }
    res.json({ success: true, message: `${symClean} added to watchlist (Sandbox)` });
  }
});

app.delete('/api/watchlist/:symbol', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const symbol = req.params.symbol.toUpperCase();

  try {
    if (isAdminUserId(userId)) {
      throw new Error('Admin personal watchlist uses isolated session store');
    }
    await db.query("DELETE FROM watchlist WHERE user_id=? AND symbol=?", [userId, symbol]);
    res.json({ success: true, message: `${symbol} removed from watchlist` });
  } catch (err) {
    console.warn("Failed to remove from DB watchlist, removing in-memory:", err.message);
    const user = getUserSessionData(userId);
    if (user.watchlist) {
      user.watchlist = user.watchlist.filter(s => s !== symbol);
    }
    res.json({ success: true, message: `${symbol} removed from watchlist (Sandbox)` });
  }
});

// === FUNDS DEPOSIT & WITHDRAWAL ===
app.post('/api/funds/deposit', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const { amount, method } = req.body;
  const numAmt = parsePositiveAmount(amount, { min: 1, max: 10_000_000 });
  
  if (!numAmt) return res.status(400).json({ success: false, message: "Deposit amount must be between ₹1 and ₹1,00,00,000." });

  const user = getUserSessionData(userId);
  const txnId = `DEP_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  let finalBalance = parseFloat((user.availableBalance + numAmt).toFixed(2));

  if (!isAdminUserId(userId)) {
    let connection = null;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      await connection.query("SELECT available_balance FROM users WHERE id=? FOR UPDATE", [userId]);
      await connection.query("UPDATE users SET available_balance = available_balance + ? WHERE id=?", [numAmt, userId]);
      await connection.query(
        "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
        [numAmt, txnId, `Deposit via ${method || 'UPI'}`, userId]
      );
      const [rows] = await connection.query("SELECT available_balance FROM users WHERE id=?", [userId]);
      if (rows && rows[0]) {
        finalBalance = parseFloat(rows[0].available_balance);
      }
      await connection.commit();
    } catch (err) {
      if (connection) {
        try { await connection.rollback(); } catch {}
      }
      logger.warn('Funds deposit DB transaction failed, executing in-memory fallback', { message: err.message });
    } finally {
      if (connection) connection.release();
    }
  }

  user.availableBalance = finalBalance;
  user.transactions.unshift({
    id: txnId,
    payment_date: new Date().toISOString(),
    payment_id: txnId,
    description: `Deposit via ${method || 'UPI'}`,
    status: "COMPLETED",
    debit: 0,
    credit: numAmt
  });

  res.json({
    success: true,
    message: `₹${numAmt.toLocaleString('en-IN')} added to wallet successfully.`,
    availableBalance: user.availableBalance
  });
});

app.post('/api/funds/withdraw', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const { amount, bankAccountId, bankLabel } = req.body;
  const numAmt = parsePositiveAmount(amount, { min: 1, max: 10_000_000 });

  if (!numAmt) return res.status(400).json({ success: false, message: "Withdrawal amount must be between ₹1 and ₹1,00,00,000." });

  const user = getUserSessionData(userId);
  const selectedBank = (user.bankAccounts || []).find(b => b.id === bankAccountId) || (user.bankAccounts || []).find(b => b.isPrimary);
  const targetLabel = bankLabel || (selectedBank ? `${selectedBank.bankName} (${selectedBank.maskedAccount})` : "Linked Bank Account");
  const txnId = `WIT_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  let finalBalance = null;
  let dbInsufficient = false;

  if (!isAdminUserId(userId)) {
    let connection = null;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      const [userRows] = await connection.query("SELECT available_balance FROM users WHERE id=? FOR UPDATE", [userId]);
      if (userRows && userRows[0]) {
        const dbBalance = parseFloat(userRows[0].available_balance);
        if (dbBalance < numAmt) {
          dbInsufficient = true;
          await connection.rollback();
        } else {
          await connection.query("UPDATE users SET available_balance = available_balance - ? WHERE id=?", [numAmt, userId]);
          await connection.query(
            "INSERT INTO users_transaction (debit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
            [numAmt, txnId, `IMPS Withdrawal to ${targetLabel}`, userId]
          );
          const [rows] = await connection.query("SELECT available_balance FROM users WHERE id=?", [userId]);
          if (rows && rows[0]) {
            finalBalance = parseFloat(rows[0].available_balance);
          }
          await connection.commit();
        }
      } else {
        await connection.rollback();
      }
    } catch (err) {
      if (connection) {
        try { await connection.rollback(); } catch {}
      }
      logger.warn('Funds withdrawal DB transaction failed, executing in-memory fallback', { message: err.message });
    } finally {
      if (connection) connection.release();
    }
  }

  if (dbInsufficient) {
    return res.status(400).json({ success: false, message: "Insufficient balance for withdrawal." });
  }

  if (finalBalance === null) {
    if (user.availableBalance < numAmt) {
      return res.status(400).json({ success: false, message: "Insufficient balance for withdrawal." });
    }
    finalBalance = parseFloat((user.availableBalance - numAmt).toFixed(2));
  }

  user.availableBalance = finalBalance;
  user.transactions.unshift({
    id: txnId,
    payment_date: new Date().toISOString(),
    payment_id: txnId,
    description: `IMPS Withdrawal to ${targetLabel}`,
    status: "COMPLETED",
    debit: numAmt,
    credit: 0
  });

  return res.json({
    success: true,
    message: `₹${numAmt.toLocaleString('en-IN')} withdrawal initiated to ${targetLabel}.`,
    availableBalance: user.availableBalance
  });
});

// ============================================================
// REAL-WORLD DATA HELPERS: AMFI MUTUAL FUNDS & INDIAN NEWS
// ============================================================
const mfNavCache = {};
async function getLiveFundNav(fund) {
  if (!fund.schemeCode) return fund;
  const now = Date.now();
  if (mfNavCache[fund.schemeCode] && (now - mfNavCache[fund.schemeCode].timestamp < 1800000)) { // 30 min cache
    return { ...fund, ...mfNavCache[fund.schemeCode].data };
  }
  try {
    const res = await fetch(`https://api.mfapi.in/mf/${fund.schemeCode}`, { signal: AbortSignal.timeout(3500) });
    if (res.ok) {
      const json = await res.json();
      if (json && json.data && json.data.length > 0) {
        const latest = json.data[0];
        const latestNav = parseFloat(latest.nav);
        const navDate = latest.date;
        const prev = json.data[1] ? parseFloat(json.data[1].nav) : latestNav;
        const return1D = prev > 0 ? parseFloat((((latestNav - prev) / prev) * 100).toFixed(2)) : fund.return1D;
        const update = {
          nav: latestNav,
          navDate,
          return1D,
          isLiveNav: true,
          historicalNav: json.data.slice(0, 30)
        };
        mfNavCache[fund.schemeCode] = { timestamp: now, data: update };
        return { ...fund, ...update };
      }
    }
  } catch (err) {
    // Fail gracefully to pre-seeded static AMFI NAV
  }
  return { ...fund, isLiveNav: false };
}

let liveNewsCache = { timestamp: 0, items: [] };
async function fetchLiveIndianNews() {
  const now = Date.now();
  if (liveNewsCache.items.length > 0 && (now - liveNewsCache.timestamp < 600000)) { // 10 min cache
    return liveNewsCache.items;
  }
  try {
    const res = await fetch('https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-IN&gl=IN&ceid=IN:en', { signal: AbortSignal.timeout(4000) });
    if (res.ok) {
      const xml = await res.text();
      const items = [];
      const regex = /<item>[\s\S]*?<title>(.*?)<\/title>[\s\S]*?<link>(.*?)<\/link>[\s\S]*?<pubDate>(.*?)<\/pubDate>[\s\S]*?<source[^>]*>(.*?)<\/source>[\s\S]*?<\/item>/g;
      let m;
      let count = 0;
      while ((m = regex.exec(xml)) !== null && count < 12) {
        const rawTitle = m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
        const link = m[2];
        const pubDate = m[3];
        const source = m[4];
        
        let category = 'Indian Stock Market';
        if (rawTitle.toLowerCase().includes('ipo')) category = 'IPO News';
        else if (rawTitle.toLowerCase().includes('mutual fund') || rawTitle.toLowerCase().includes('sip')) category = 'Mutual Funds';
        else if (rawTitle.toLowerCase().includes('tcs') || rawTitle.toLowerCase().includes('reliance') || rawTitle.toLowerCase().includes('infosys') || rawTitle.toLowerCase().includes('hdfc')) category = 'Company News';
        
        items.push({
          id: `live-news-${count + 1}`,
          title: rawTitle,
          link,
          pubDate,
          time: new Date(pubDate).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          source: source || 'Market Wire',
          category,
          sentiment: rawTitle.toLowerCase().includes('surge') || rawTitle.toLowerCase().includes('rally') || rawTitle.toLowerCase().includes('gain') ? 'BULLISH' : (rawTitle.toLowerCase().includes('fall') || rawTitle.toLowerCase().includes('drop') || rawTitle.toLowerCase().includes('loss') ? 'BEARISH' : 'NEUTRAL'),
          summary: rawTitle,
          isLiveApi: true
        });
        count++;
      }
      if (items.length > 0) {
        liveNewsCache = { timestamp: now, items };
        return items;
      }
    }
  } catch (err) {
    console.warn("Live RSS news fetch fallback:", err.message);
  }
  return INDIAN_MARKET_NEWS;
}

// ============================================================
// 1. IPO MODULE ENDPOINTS
// ============================================================
const IPO_MONTH_MAP = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
};

function parseIpoDateStr(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split(/\s+/);
  if (parts.length !== 3) return null;
  const day = parseInt(parts[0], 10);
  const month = IPO_MONTH_MAP[parts[1].slice(0, 3).toLowerCase()];
  const year = parseInt(parts[2], 10);
  if (isNaN(day) || month === undefined || isNaN(year)) return null;
  return Date.UTC(year, month, day);
}

function getTodayIstUtcMs() {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate());
}

function resolveIpoStatus(ipo) {
  if (!ipo) return 'UPCOMING';
  if (ipo.manualStatusOverride && ipo.status) return String(ipo.status).toUpperCase();

  const todayMs = getTodayIstUtcMs();
  const openMs = parseIpoDateStr(ipo.openDate);
  const closeMs = parseIpoDateStr(ipo.closeDate);
  const listingMs = parseIpoDateStr(ipo.listingDate);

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
}

function enrichIpoRecord(ipo) {
  const status = resolveIpoStatus(ipo);
  const symUpper = String(ipo.symbol || '').toUpperCase();
  const cached = livePricesCache[symUpper];
  const currentPrice = (status === 'LISTED' && cached && cached.price > 0)
    ? cached.price
    : ipo.currentPrice;

  const listingGainPercent = (status === 'LISTED' && ipo.listingPrice && ipo.maxPrice)
    ? parseFloat((((ipo.listingPrice - ipo.maxPrice) / ipo.maxPrice) * 100).toFixed(2))
    : null;

  return {
    ...ipo,
    status,
    currentPrice,
    listingGainPercent,
    isLiveMarketPrice: Boolean(status === 'LISTED' && cached && cached.price > 0)
  };
}

app.get('/api/ipos', async (req, res) => {
  const { status, search } = req.query;

  // Lazily refresh live prices for NSE-listed IPOs (bounded wait so offline/slow network never stalls UI)
  const listedNseSymbols = IN_MEMORY_IPOS
    .filter(i => resolveIpoStatus(i) === 'LISTED' && NSE_SYMBOL_SET.has(String(i.symbol || '').toUpperCase()))
    .map(i => String(i.symbol).toUpperCase())
    .filter(sym => !livePricesCache[sym])
    .slice(0, 6);

  if (listedNseSymbols.length > 0 && req.query.enrich !== '0') {
    await Promise.race([
      Promise.allSettled(listedNseSymbols.map(sym => fetchYahooPrice(sym))),
      new Promise(resolve => setTimeout(resolve, 1200))
    ]);
  }

  let ipos = IN_MEMORY_IPOS.map(enrichIpoRecord);

  if (status && status !== 'ALL') {
    ipos = ipos.filter(i => i.status.toUpperCase() === status.toUpperCase());
  }
  if (search) {
    const q = search.toLowerCase();
    ipos = ipos.filter(i =>
      i.company.toLowerCase().includes(q) ||
      i.symbol.toLowerCase().includes(q) ||
      (i.ipoName && i.ipoName.toLowerCase().includes(q))
    );
  }

  res.json({ success: true, count: ipos.length, data: ipos });
});

app.get('/api/ipos/my-applications', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const user = getUserSessionData(userId);
  if (!isAdminUserId(userId)) {
    try {
      const [rows] = await db.query("SELECT * FROM ipo_applications WHERE user_id=? ORDER BY applied_at DESC", [userId]);
      if (rows.length > 0) return res.json({ success: true, data: rows });
    } catch (e) {}
  }
  res.json({ success: true, data: user.ipoApplications || [] });
});

app.get('/api/ipos/:id', (req, res) => {
  const ipo = IN_MEMORY_IPOS.find(i => i.id === req.params.id);
  if (!ipo) return res.status(404).json({ success: false, message: "IPO record not found" });
  res.json({ success: true, data: enrichIpoRecord(ipo) });
});

app.post('/api/ipos/apply', authenticateToken, async (req, res) => {
  const { ipoId, investorCategory = 'RETAIL', lots = 1, upiId } = req.body;
  if (!ipoId) return res.status(400).json({ success: false, message: "IPO ID is required" });
  if (!upiId || !upiId.includes('@')) return res.status(400).json({ success: false, message: "A valid UPI ID (e.g. yourname@okaxis) is required for ASBA mandate simulation" });
  
  const lotsCount = parseInt(lots, 10);
  if (isNaN(lotsCount) || lotsCount < 1) return res.status(400).json({ success: false, message: "Lots must be at least 1" });

  const ipo = IN_MEMORY_IPOS.find(i => i.id === ipoId);
  if (!ipo) return res.status(404).json({ success: false, message: "IPO not found" });

  const resolvedStatus = resolveIpoStatus(ipo);
  if (resolvedStatus !== 'OPEN' && resolvedStatus !== 'CURRENT') {
    return res.status(400).json({ success: false, message: `Cannot apply: IPO bidding is currently ${resolvedStatus}` });
  }

  const bidPrice = ipo.maxPrice;
  const totalAmount = lotsCount * ipo.lotSize * bidPrice;
  const applicationNo = `IPO-APP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

  const userId = req.user.id;
  const user = getUserSessionData(userId);

  if (user.availableBalance < totalAmount) {
    return res.status(400).json({
      success: false,
      message: `Insufficient wallet balance. Required: ₹${totalAmount.toLocaleString('en-IN')}, Available: ₹${user.availableBalance.toLocaleString('en-IN')}`
    });
  }

  // Deduct balance as simulated ASBA hold
  user.availableBalance -= totalAmount;
  const appRecord = {
    id: (user.ipoApplications.length + 1),
    applicationNo,
    ipoId,
    company: ipo.company,
    symbol: ipo.symbol,
    investorCategory,
    lots: lotsCount,
    shares: lotsCount * ipo.lotSize,
    bidPrice,
    totalAmount,
    upiId,
    status: 'APPLIED',
    allottedShares: 0,
    refundAmount: 0.00,
    appliedAt: new Date().toISOString()
  };
  user.ipoApplications.unshift(appRecord);

  // Add transaction
  user.transactions.unshift({
    id: `TXN_IPO_${Date.now()}`,
    payment_id: `pay_IPO_${applicationNo}`,
    payment_date: new Date().toISOString(),
    description: `ASBA Mandate Block for ${lotsCount} lot(s) of ${ipo.company}`,
    debit: totalAmount,
    credit: 0,
    status: 'COMPLETED'
  });

  // Persist via DB-first dataRepo (best-effort; falls back cleanly if DB is offline)
  persistIpoApplicationDb(userId, { ...appRecord, amountBlocked: totalAmount }).catch(() => {});
  // Try saving to MySQL if active (skip for isolated admin personal sandbox)
  if (!isAdminUserId(userId)) {
    try {
      await db.query(
        "INSERT INTO ipo_applications (application_no, user_id, ipo_id, company, investor_category, lots, bid_price, total_amount, upi_id, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPLIED')",
        [applicationNo, userId, ipoId, ipo.company, investorCategory, lotsCount, bidPrice, totalAmount, upiId]
      );
      await db.query("UPDATE users SET available_balance = available_balance - ? WHERE id=?", [totalAmount, userId]);
    } catch (dbErr) {
      // In-memory handled
    }
  }

  res.json({
    success: true,
    message: `Simulated ASBA application submitted successfully for ${ipo.company}! Mandate blocked on UPI: ${upiId}`,
    application: appRecord,
    availableBalance: user.availableBalance
  });
});

app.post('/api/ipos/allotment-check', (req, res) => {
  const { pan, ipoId } = req.body;
  const ipo = IN_MEMORY_IPOS.find(i => i.id === ipoId) || IN_MEMORY_IPOS[0];
  const allocated = Math.random() > 0.45;
  res.json({
    success: true,
    pan: pan || "ABCDE1234F",
    company: ipo.company,
    status: allocated ? "ALLOTTED" : "NOT ALLOTTED",
    sharesAllotted: allocated ? ipo.lotSize : 0,
    refundAmount: allocated ? "₹0.00" : `₹${ipo.minInvestment.toLocaleString('en-IN')}`,
    message: allocated 
      ? `Congratulations! 1 Lot (${ipo.lotSize} shares) of ${ipo.company} allotted to PAN ${pan || 'ABCDE1234F'}.`
      : `No allotment received for PAN ${pan || 'ABCDE1234F'}. Unblocked funds returned to bank account.`
  });
});

// ============================================================
// 2. MUTUAL FUND MODULE ENDPOINTS (REAL AMFI DATA VIA MFAPI.IN)
// ============================================================
app.get('/api/mutual-funds', async (req, res) => {
  const { category, search, sortBy } = req.query;
  let funds = await Promise.all(IN_MEMORY_MUTUAL_FUNDS.map(f => getLiveFundNav(f)));

  if (category && category !== 'ALL') {
    funds = funds.filter(f => 
      f.category.toLowerCase().includes(category.toLowerCase()) || 
      f.mainCategory.toLowerCase().includes(category.toLowerCase())
    );
  }

  if (search) {
    const q = search.toLowerCase();
    funds = funds.filter(f => f.name.toLowerCase().includes(q) || f.fundHouse.toLowerCase().includes(q));
  }

  if (sortBy === 'returns1y') funds.sort((a, b) => b.return1Y - a.return1Y);
  else if (sortBy === 'returns3y') funds.sort((a, b) => b.return3Y - a.return3Y);
  else if (sortBy === 'returns5y') funds.sort((a, b) => b.return5Y - a.return5Y);
  else if (sortBy === 'rating') funds.sort((a, b) => b.rating - a.rating);

  res.json({ success: true, count: funds.length, data: funds });
});

app.get('/api/mutual-funds/:id', async (req, res) => {
  const rawFund = IN_MEMORY_MUTUAL_FUNDS.find(f => f.id === req.params.id || f.schemeCode === parseInt(req.params.id, 10));
  if (!rawFund) return res.status(404).json({ success: false, message: "Mutual fund not found" });

  const fund = await getLiveFundNav(rawFund);
  res.json({ success: true, data: fund });
});

app.post('/api/mutual-funds/invest', authenticateToken, async (req, res) => {
  const { fundId, amount, folioNumber } = req.body;
  const investAmt = parseFloat(amount);
  if (isNaN(investAmt) || investAmt <= 0) {
    return res.status(400).json({ success: false, message: "Valid investment amount is required" });
  }

  const rawFund = IN_MEMORY_MUTUAL_FUNDS.find(f => f.id === fundId);
  if (!rawFund) return res.status(404).json({ success: false, message: "Mutual fund not found" });
  const fund = await getLiveFundNav(rawFund);

  if (investAmt < fund.minLumpsum) {
    return res.status(400).json({ success: false, message: `Minimum investment for ${fund.name} is ₹${fund.minLumpsum.toLocaleString('en-IN')}` });
  }

  const userId = req.user.id;
  const user = getUserSessionData(userId);

  if (user.availableBalance < investAmt) {
    return res.status(400).json({ success: false, message: "Insufficient wallet balance to complete investment" });
  }

  const unitsAllotted = parseFloat((investAmt / fund.nav).toFixed(4));
  user.availableBalance -= investAmt;

  const existingHolding = user.mfHoldings.find(h => h.fundId === fund.id);
  if (existingHolding) {
    const totalUnits = existingHolding.units + unitsAllotted;
    const totalInvested = existingHolding.investedAmount + investAmt;
    existingHolding.units = parseFloat(totalUnits.toFixed(4));
    existingHolding.investedAmount = parseFloat(totalInvested.toFixed(2));
    existingHolding.averageNav = parseFloat((totalInvested / totalUnits).toFixed(4));
    existingHolding.currentNav = fund.nav;
    existingHolding.currentValue = parseFloat((totalUnits * fund.nav).toFixed(2));
  } else {
    user.mfHoldings.unshift({
      id: user.mfHoldings.length + 1,
      fundId: fund.id,
      fundName: fund.name,
      category: fund.category,
      folioNumber: folioNumber || `FOLIO-${fund.id.toUpperCase()}-${Math.floor(10000 + Math.random() * 90000)}`,
      units: unitsAllotted,
      investedAmount: investAmt,
      averageNav: fund.nav,
      currentNav: fund.nav,
      currentValue: investAmt,
      purchaseDate: new Date().toISOString()
    });
  }

  // Persist MF holding asynchronously when MySQL is available
  const latestMfHolding = user.mfHoldings.find((h) => h.fundId === fund.id);
  if (latestMfHolding) persistMutualFundHoldingDb(userId, latestMfHolding).catch(() => {});

  user.transactions.unshift({
    id: `TXN_MF_${Date.now()}`,
    payment_id: `pay_MF_${Math.floor(100000 + Math.random() * 900000)}`,
    payment_date: new Date().toISOString(),
    description: `Lumpsum investment of ₹${investAmt.toLocaleString('en-IN')} in ${fund.name}`,
    debit: investAmt,
    credit: 0,
    status: 'COMPLETED'
  });

  res.json({
    success: true,
    message: `Successfully invested ₹${investAmt.toLocaleString('en-IN')}! Allotted ${unitsAllotted} units at NAV ₹${fund.nav}`,
    unitsAllotted,
    availableBalance: user.availableBalance
  });
});

app.post('/api/mutual-funds/redeem', authenticateToken, async (req, res) => {
  const { fundId, amount, redeemAll = false } = req.body || {};
  if (!fundId) {
    return res.status(400).json({ success: false, message: "fundId is required to redeem mutual fund units." });
  }

  const userId = req.user.id;
  const user = await syncUserBalanceAndTxnsFromDb(userId);
  if (!Array.isArray(user.mfHoldings)) user.mfHoldings = [];

  const holdingIndex = user.mfHoldings.findIndex(
    (h) => h.fundId === fundId || String(h.id) === String(fundId)
  );
  if (holdingIndex < 0) {
    return res.status(404).json({ success: false, message: "Mutual fund holding not found in your portfolio." });
  }

  const holding = user.mfHoldings[holdingIndex];
  const rawFund = IN_MEMORY_MUTUAL_FUNDS.find((f) => f.id === holding.fundId);
  const liveNav = rawFund ? (await getLiveFundNav(rawFund)).nav : (holding.currentNav || holding.averageNav);
  const nav = parseFloat(liveNav) > 0 ? parseFloat(liveNav) : (parseFloat(holding.currentNav || holding.averageNav) || 1);
  const currentValue = parseFloat((holding.units * nav).toFixed(2));

  if (holding.units <= 0 || currentValue <= 0) {
    return res.status(400).json({ success: false, message: "No redeemable units available in this holding." });
  }

  const redeemAmount = redeemAll ? currentValue : parsePositiveAmount(amount, { min: 1, max: currentValue + 0.01 });
  if (!redeemAmount || redeemAmount > currentValue + 0.01) {
    return res.status(400).json({
      success: false,
      message: `Enter a valid redemption amount between ₹1 and ₹${currentValue.toLocaleString('en-IN')}.`
    });
  }

  const actualRedeem = Math.min(redeemAmount, currentValue);
  const unitsRedeemed = redeemAll || actualRedeem >= currentValue - 0.01
    ? holding.units
    : parseFloat((actualRedeem / nav).toFixed(4));
  const ratio = holding.units > 0 ? Math.min(1, unitsRedeemed / holding.units) : 1;
  const remainingUnits = parseFloat(Math.max(0, holding.units - unitsRedeemed).toFixed(4));
  const txnId = `TXN_MF_RED_${Date.now()}`;

  let updatedBalance = parseFloat((user.availableBalance + actualRedeem).toFixed(2));
  if (!isAdminUserId(userId)) {
    let connection = null;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      await connection.query("UPDATE users SET available_balance = available_balance + ? WHERE id=?", [actualRedeem, userId]);
      await connection.query(
        "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
        [actualRedeem, txnId, `Redeemed ${unitsRedeemed} units of ${holding.fundName}`, userId]
      );
      const [rows] = await connection.query("SELECT available_balance FROM users WHERE id=?", [userId]);
      if (rows && rows[0]) updatedBalance = parseFloat(rows[0].available_balance);
      await connection.commit();
    } catch (dbErr) {
      if (connection) { try { await connection.rollback(); } catch {} }
      logger.debug('MF redeem DB balance update skipped (in-memory updated)', { reason: dbErr.message });
    } finally {
      if (connection) connection.release();
    }
  }

  user.availableBalance = updatedBalance;
  let remainingHolding = null;
  if (remainingUnits <= 0.0001) {
    user.mfHoldings.splice(holdingIndex, 1);
    deleteMutualFundHoldingDb(userId, holding.fundId).catch(() => {});
  } else {
    holding.units = remainingUnits;
    holding.investedAmount = parseFloat(Math.max(0, holding.investedAmount * (1 - ratio)).toFixed(2));
    holding.currentNav = nav;
    holding.currentValue = parseFloat((remainingUnits * nav).toFixed(2));
    remainingHolding = holding;
    persistMutualFundHoldingDb(userId, holding).catch(() => {});
  }

  user.transactions.unshift({
    id: txnId,
    payment_id: txnId,
    payment_date: new Date().toISOString(),
    description: `Redeemed ${unitsRedeemed} units of ${holding.fundName} @ NAV ₹${nav}`,
    debit: 0,
    credit: actualRedeem,
    status: 'COMPLETED'
  });

  logAuditEvent({
    userId,
    action: 'MF_REDEEM',
    entityType: 'MUTUAL_FUND',
    entityId: holding.fundId,
    ipAddress: getClientIp(req),
    metadata: { fundName: holding.fundName, unitsRedeemed, redeemedAmount: actualRedeem, nav }
  }).catch(() => {});

  return res.json({
    success: true,
    message: `Redeemed ₹${actualRedeem.toLocaleString('en-IN')} (${unitsRedeemed} units) from ${holding.fundName} into your wallet.`,
    redeemedAmount: actualRedeem,
    unitsRedeemed,
    nav,
    availableBalance: updatedBalance,
    remainingHolding
  });
});

// ============================================================
// 3. SIP MODULE ENDPOINTS
// ============================================================
app.get('/api/sip', optionalAuthenticateToken, async (req, res) => {
  if (!req.user) {
    const authHeader = req.headers['authorization'];
    if (authHeader) {
      return res.status(401).json({ success: false, message: "Invalid session" });
    }
    return res.json({ success: true, data: [] });
  }
  
  try {
    const user = getUserSessionData(req.user.id);

    // Sync live NAV for active SIPs
    const updatedPlans = await Promise.all((user.sipPlans || []).map(async plan => {
      const fund = IN_MEMORY_MUTUAL_FUNDS.find(f => f.id === plan.fundId);
      if (fund) {
        const live = await getLiveFundNav(fund);
        const currentVal = parseFloat((plan.unitsAllocated * live.nav).toFixed(2));
        const estimatedProfit = currentVal - plan.totalInvested;
        return {
          ...plan,
          currentNav: live.nav,
          currentValue: currentVal,
          unrealizedProfit: parseFloat(estimatedProfit.toFixed(2)),
          unrealizedProfitPct: plan.totalInvested > 0 ? parseFloat(((estimatedProfit / plan.totalInvested) * 100).toFixed(2)) : 0
        };
      }
      return plan;
    }));

    res.json({ success: true, data: updatedPlans });
  } catch (err) {
    res.status(401).json({ success: false, message: "Invalid session" });
  }
});

app.post('/api/sip/create', authenticateToken, async (req, res) => {
  const { fundId, installmentAmount, frequency = 'MONTHLY', sipDay = 5, durationMonths = 36, expectedReturn = 12.00, executeFirstNow = true } = req.body;
  const amount = parseFloat(installmentAmount);
  if (isNaN(amount) || amount <= 0) return res.status(400).json({ success: false, message: "Valid installment amount required" });

  const rawFund = IN_MEMORY_MUTUAL_FUNDS.find(f => f.id === fundId);
  if (!rawFund) return res.status(404).json({ success: false, message: "Mutual fund not found" });
  const fund = await getLiveFundNav(rawFund);

  if (amount < fund.minSip) {
    return res.status(400).json({ success: false, message: `Minimum SIP installment for this fund is ₹${fund.minSip.toLocaleString('en-IN')}` });
  }

  const userId = req.user.id;
  const user = getUserSessionData(userId);

  if (executeFirstNow && user.availableBalance < amount) {
    return res.status(400).json({ success: false, message: "Insufficient balance to debit the first SIP installment" });
  }

  let unitsAllocated = 0;
  let installmentsPaid = 0;
  let totalInvested = 0;

  if (executeFirstNow) {
    user.availableBalance -= amount;
    unitsAllocated = parseFloat((amount / fund.nav).toFixed(4));
    installmentsPaid = 1;
    totalInvested = amount;

    user.transactions.unshift({
      id: `TXN_SIP_${Date.now()}`,
      payment_id: `pay_SIP_${Date.now().toString().slice(-6)}`,
      payment_date: new Date().toISOString(),
      description: `First SIP Installment (#1) for ${fund.name}`,
      debit: amount,
      credit: 0,
      status: 'COMPLETED'
    });
  }

  const nextDate = new Date();
  nextDate.setMonth(nextDate.getMonth() + 1);
  nextDate.setDate(parseInt(sipDay, 10) || 5);

  const sipCode = `SIP-${fund.symbol || fund.id.toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
  const newPlan = {
    id: user.sipPlans.length + 1,
    sipCode,
    fundId: fund.id,
    fundName: fund.name,
    frequency,
    installmentAmount: amount,
    sipDay: parseInt(sipDay, 10) || 5,
    durationMonths: parseInt(durationMonths, 10) || 36,
    expectedReturn: parseFloat(expectedReturn) || 12.00,
    status: 'ACTIVE',
    installmentsPaid,
    totalInvested,
    unitsAllocated,
    currentNav: fund.nav,
    currentValue: parseFloat((unitsAllocated * fund.nav).toFixed(2)),
    startDate: new Date().toISOString(),
    nextInstallmentDate: nextDate.toISOString().split('T')[0]
  };

  user.sipPlans.unshift(newPlan);
  upsertSipPlanDb(userId, newPlan).catch(() => {});

  res.json({
    success: true,
    message: `SIP successfully registered! Next auto-debit scheduled on ${newPlan.nextInstallmentDate}`,
    sipPlan: newPlan,
    availableBalance: user.availableBalance
  });
});

app.put('/api/sip/:id/status', authenticateToken, (req, res) => {
  const { status } = req.body; // ACTIVE, PAUSED, CANCELLED
  const planId = parseInt(req.params.id, 10);
  const user = getUserSessionData(req.user.id);
  const plan = user.sipPlans.find(p => p.id === planId);
  if (!plan) return res.status(404).json({ success: false, message: "SIP plan not found" });

  plan.status = status;
  upsertSipPlanDb(req.user.id, plan).catch(() => {});
  res.json({ success: true, message: `SIP has been ${status.toLowerCase()} successfully`, plan });
});

app.put('/api/sip/:id/modify', authenticateToken, (req, res) => {
  const { installmentAmount, sipDay } = req.body;
  const planId = parseInt(req.params.id, 10);
  const user = getUserSessionData(req.user.id);
  const plan = user.sipPlans.find(p => p.id === planId);
  if (!plan) return res.status(404).json({ success: false, message: "SIP plan not found" });

  if (installmentAmount) plan.installmentAmount = parseFloat(installmentAmount);
  if (sipDay) plan.sipDay = parseInt(sipDay, 10);
  upsertSipPlanDb(req.user.id, plan).catch(() => {});

  res.json({ success: true, message: "SIP modified successfully", plan });
});

app.post('/api/sip/:id/redeem', authenticateToken, async (req, res) => {
  const planId = parseInt(req.params.id, 10);
  const userId = req.user.id;
  const user = await syncUserBalanceAndTxnsFromDb(userId);
  if (!Array.isArray(user.sipPlans)) user.sipPlans = [];

  const plan = user.sipPlans.find((p) => p.id === planId);
  if (!plan) return res.status(404).json({ success: false, message: "SIP plan not found." });
  if (plan.status === 'REDEEMED') {
    return res.status(400).json({ success: false, message: "This SIP plan has already been redeemed." });
  }

  const rawFund = IN_MEMORY_MUTUAL_FUNDS.find((f) => f.id === plan.fundId);
  const liveNav = rawFund ? (await getLiveFundNav(rawFund)).nav : (plan.currentNav || 0);
  const units = parseFloat(plan.unitsAllocated) || 0;
  const computedValue = units > 0 && liveNav > 0
    ? parseFloat((units * liveNav).toFixed(2))
    : parseFloat((plan.currentValue || plan.totalInvested || 0).toFixed(2));

  if (computedValue <= 0) {
    return res.status(400).json({ success: false, message: "No invested value available to redeem in this SIP." });
  }

  const txnId = `TXN_SIP_RED_${Date.now()}`;
  let updatedBalance = parseFloat((user.availableBalance + computedValue).toFixed(2));
  if (!isAdminUserId(userId)) {
    let connection = null;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      await connection.query("UPDATE users SET available_balance = available_balance + ? WHERE id=?", [computedValue, userId]);
      await connection.query(
        "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
        [computedValue, txnId, `Redeemed SIP ${plan.sipCode} (${plan.fundName})`, userId]
      );
      const [rows] = await connection.query("SELECT available_balance FROM users WHERE id=?", [userId]);
      if (rows && rows[0]) updatedBalance = parseFloat(rows[0].available_balance);
      await connection.commit();
    } catch (dbErr) {
      if (connection) { try { await connection.rollback(); } catch {} }
      logger.debug('SIP redeem DB balance update skipped (in-memory updated)', { reason: dbErr.message });
    } finally {
      if (connection) connection.release();
    }
  }

  user.availableBalance = updatedBalance;
  plan.status = 'REDEEMED';
  plan.redeemedAmount = computedValue;
  plan.redeemedAt = new Date().toISOString();
  plan.unitsAllocated = 0;
  plan.currentValue = 0;
  plan.totalInvested = 0;
  upsertSipPlanDb(userId, plan).catch(() => {});

  user.transactions.unshift({
    id: txnId,
    payment_id: txnId,
    payment_date: new Date().toISOString(),
    description: `Redeemed SIP ${plan.sipCode} — ${plan.fundName}`,
    debit: 0,
    credit: computedValue,
    status: 'COMPLETED'
  });

  logAuditEvent({
    userId,
    action: 'SIP_REDEEM',
    entityType: 'SIP',
    entityId: String(plan.id),
    ipAddress: getClientIp(req),
    metadata: { sipCode: plan.sipCode, fundName: plan.fundName, unitsRedeemed: units, redeemedAmount: computedValue }
  }).catch(() => {});

  return res.json({
    success: true,
    message: `Redeemed ₹${computedValue.toLocaleString('en-IN')} from SIP ${plan.sipCode} into your wallet.`,
    redeemedAmount: computedValue,
    availableBalance: updatedBalance,
    plan
  });
});

app.get('/api/sip/:id/transactions', authenticateToken, (req, res) => {
  const planId = parseInt(req.params.id, 10);
  const user = getUserSessionData(req.user.id);
  const plan = user.sipPlans.find(p => p.id === planId);
  if (!plan) return res.status(404).json({ success: false, message: "SIP plan not found" });

  const txns = [];
  for (let i = 1; i <= plan.installmentsPaid; i++) {
    txns.push({
      installmentNo: i,
      amount: plan.installmentAmount,
      date: new Date(Date.now() - (plan.installmentsPaid - i) * 30 * 86400000).toISOString().split('T')[0],
      status: 'EXECUTED',
      unitsAllotted: (plan.installmentAmount / (plan.currentNav || 85.0)).toFixed(4)
    });
  }
  res.json({ success: true, data: txns });
});

// ============================================================
// 4. UNIFIED MULTI-ASSET PORTFOLIO ENDPOINT
// ============================================================
app.get('/api/portfolio/unified', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const user = await syncUserBalanceAndTxnsFromDb(userId);

  // 1. Stock holdings valuation
  let stockInvested = 0;
  let stockCurrent = 0;
  let stockDayProfit = 0;

  const stockHoldings = (user.holdings || []).map(h => {
    const rawSym = getHoldingSymbol(h);
    const sym = rawSym.replace(/\.NS$|\.BO$/i, '');
    const avg = getHoldingAvgPrice(h);
    const qty = parseInt(h.qty, 10) || 0;
    const quote = livePricesCache[rawSym] || livePricesCache[sym] || STOCKS_DATABASE.find(s => s.symbol === sym) || { price: avg, change: 0, changePercent: 0 };
    const inv = qty * avg;
    const cur = qty * (quote.price || avg);
    const dayP = qty * (quote.change || 0);

    stockInvested += inv;
    stockCurrent += cur;
    stockDayProfit += dayP;

    return {
      symbol: sym,
      qty,
      avgPrice: parseFloat(avg.toFixed(2)),
      currentPrice: parseFloat((quote.price || avg).toFixed(2)),
      invested: parseFloat(inv.toFixed(2)),
      currentValue: parseFloat(cur.toFixed(2)),
      pnl: parseFloat((cur - inv).toFixed(2)),
      pnlPercent: inv > 0 ? parseFloat((((cur - inv) / inv) * 100).toFixed(2)) : 0,
      dayChange: quote.change || 0
    };
  });

  // 2. Mutual fund holdings valuation
  let mfInvested = 0;
  let mfCurrent = 0;
  const mfHoldings = (user.mfHoldings || []).map(m => {
    mfInvested += m.investedAmount;
    mfCurrent += m.currentValue;
    return {
      ...m,
      pnl: m.currentValue - m.investedAmount,
      pnlPercent: m.investedAmount > 0 ? ((m.currentValue - m.investedAmount) / m.investedAmount) * 100 : 0
    };
  });

  // 3. SIP valuation
  let sipInvested = 0;
  let sipCurrent = 0;
  (user.sipPlans || []).forEach(s => {
    sipInvested += s.totalInvested;
    sipCurrent += (s.currentValue || s.totalInvested);
  });

  // 4. IPO applications valuation
  let ipoInvested = 0;
  let ipoCurrent = 0;
  (user.ipoApplications || []).forEach(a => {
    ipoInvested += a.totalAmount;
    // If allotted, calculate current value
    const ipo = IN_MEMORY_IPOS.find(i => i.id === a.ipoId);
    if (a.status === 'ALLOTTED' && ipo && ipo.listingPrice) {
      ipoCurrent += a.allottedShares * ipo.listingPrice;
    } else {
      ipoCurrent += a.totalAmount; // ASBA blocked cash
    }
  });

  const totalInvested = stockInvested + mfInvested + sipInvested + ipoInvested;
  const currentAssetsValue = stockCurrent + mfCurrent + sipCurrent + ipoCurrent;
  const netWorth = user.availableBalance + currentAssetsValue;
  const totalProfit = currentAssetsValue - totalInvested;
  const totalProfitPercent = totalInvested > 0 ? (totalProfit / totalInvested) * 100 : 0;

  const allocation = [
    { label: 'Indian Stocks', value: stockCurrent, percent: netWorth > 0 ? (stockCurrent / netWorth) * 100 : 0, color: '#00D4FF' },
    { label: 'Mutual Funds', value: mfCurrent, percent: netWorth > 0 ? (mfCurrent / netWorth) * 100 : 0, color: '#10B981' },
    { label: 'Active SIPs', value: sipCurrent, percent: netWorth > 0 ? (sipCurrent / netWorth) * 100 : 0, color: '#8B5CF6' },
    { label: 'IPO ASBA', value: ipoCurrent, percent: netWorth > 0 ? (ipoCurrent / netWorth) * 100 : 0, color: '#F59E0B' },
    { label: 'Available Cash', value: user.availableBalance, percent: netWorth > 0 ? (user.availableBalance / netWorth) * 100 : 0, color: '#3B82F6' }
  ];

  res.json({
    success: true,
    portfolio: {
      profile: {
        name: `${user.firstname} ${user.lastname}`,
        email: user.email,
        mobile: user.mobile,
        pan: user.pan,
        availableBalance: user.availableBalance,
        totalNetWorth: parseFloat(netWorth.toFixed(2)),
        totalInvested: parseFloat(totalInvested.toFixed(2)),
        currentAssetsValue: parseFloat(currentAssetsValue.toFixed(2)),
        overallProfit: parseFloat(totalProfit.toFixed(2)),
        overallProfitPercent: parseFloat(totalProfitPercent.toFixed(2)),
        todaysProfit: parseFloat(stockDayProfit.toFixed(2)),
        todaysProfitPercent: stockInvested > 0 ? parseFloat(((stockDayProfit / stockInvested) * 100).toFixed(2)) : 0,
        xirr: computePortfolioXirr({
          totalInvested,
          currentValue: currentAssetsValue,
          earliestDate: [
            ...(user.mfHoldings || []).map((m) => m.purchaseDate),
            ...(user.sipPlans || []).map((s) => s.startDate),
            ...(user.ipoApplications || []).map((a) => a.appliedAt),
            ...(user.orders || []).map((o) => o.time)
          ].filter(Boolean).sort()[0] || null
        })
      },
      stockMetrics: { invested: stockInvested, current: stockCurrent, pnl: stockCurrent - stockInvested, count: stockHoldings.length, holdings: stockHoldings },
      mfMetrics: { invested: mfInvested, current: mfCurrent, pnl: mfCurrent - mfInvested, count: mfHoldings.length, holdings: mfHoldings },
      sipMetrics: { invested: sipInvested, current: sipCurrent, count: (user.sipPlans || []).length, plans: user.sipPlans || [] },
      ipoMetrics: { invested: ipoInvested, current: ipoCurrent, count: (user.ipoApplications || []).length, applications: user.ipoApplications || [] },
      allocation
    }
  });
});

// ============================================================
// 5. LIVE INDIAN FINANCIAL NEWS & RSS ENDPOINT
// ============================================================
app.get('/api/news', async (req, res) => {
  const news = await fetchLiveIndianNews();
  res.json({ success: true, news, corporateActions: CORPORATE_ACTIONS });
});

app.get('/api/news/live', async (req, res) => {
  const news = await fetchLiveIndianNews();
  res.json({ success: true, count: news.length, data: news });
});

// ============================================================
// 6. ADMIN PANEL ENDPOINTS (EXCLUSIVE ADMIN ACCESS ONLY)
// ============================================================
const getAllPlatformUsersForAdmin = async () => {
  const byKey = new Map();

  IN_MEMORY_USERS.forEach((u) => {
    if (u.id === ADMIN_ACCOUNT.id || isAdminIdentifier(u.email)) return;
    byKey.set(String(u.email || u.id).toLowerCase(), {
      id: u.id,
      name: `${u.firstname} ${u.lastname}`.trim(),
      email: u.email,
      mobile: u.mobile,
      pan: u.pan,
      role: 'user',
      availableBalance: parseFloat(u.availableBalance || 0),
      ordersCount: (u.orders || []).length,
      sipCount: (u.sipPlans || []).length,
      ipoCount: (u.ipoApplications || []).length,
      source: 'session'
    });
  });

  try {
    const [rows] = await db.query(
      "SELECT id, firstname, lastname, email, mobile_number, PANCARD_number, available_balance FROM users ORDER BY id DESC"
    );
    for (const row of rows) {
      if (isAdminIdentifier(row.email) || isAdminIdentifier(row.mobile_number)) continue;
      const key = String(row.email || row.id).toLowerCase();
      const existing = byKey.get(key);
      if (existing) {
        existing.id = row.id;
        existing.source = 'mysql+session';
      } else {
        byKey.set(key, {
          id: row.id,
          name: `${row.firstname} ${row.lastname}`.trim(),
          email: row.email,
          mobile: row.mobile_number,
          pan: row.PANCARD_number,
          role: 'user',
          availableBalance: parseFloat(row.available_balance || 0),
          ordersCount: 0,
          sipCount: 0,
          ipoCount: 0,
          source: 'mysql'
        });
      }
    }
  } catch (e) {}

  return Array.from(byKey.values());
};

app.get('/api/admin/stats', authenticateToken, requireAdmin, async (req, res) => {
  const usersList = await getAllPlatformUsersForAdmin();
  let totalUsers = usersList.length;
  let totalOrders = 0;
  let totalSIPs = 0;
  let totalIPOs = 0;
  let totalTurnover = 0;

  IN_MEMORY_USERS.forEach(u => {
    if (u.id === ADMIN_ACCOUNT.id) return;
    totalOrders += (u.orders || []).length;
    totalSIPs += (u.sipPlans || []).length;
    totalIPOs += (u.ipoApplications || []).length;
    (u.orders || []).forEach(o => totalTurnover += (o.qty * (o.price || 0)));
  });

  res.json({
    success: true,
    stats: {
      totalUsers,
      totalOrders,
      totalSIPs,
      totalIPOs,
      totalTurnover: parseFloat(totalTurnover.toFixed(2)),
      activeIposCount: IN_MEMORY_IPOS.filter(i => resolveIpoStatus(i) === 'OPEN').length,
      upcomingIposCount: IN_MEMORY_IPOS.filter(i => resolveIpoStatus(i) === 'UPCOMING').length,
      closedIposCount: IN_MEMORY_IPOS.filter(i => resolveIpoStatus(i) === 'CLOSED').length,
      listedIposCount: IN_MEMORY_IPOS.filter(i => resolveIpoStatus(i) === 'LISTED').length,
      totalMutualFundsCount: IN_MEMORY_MUTUAL_FUNDS.length,
      systemHealth: "100% OPERATIONAL"
    }
  });
});

app.get('/api/admin/users', authenticateToken, requireAdmin, async (req, res) => {
  const usersList = await getAllPlatformUsersForAdmin();
  res.json({ success: true, data: usersList });
});

app.put('/api/admin/users/:id/balance', authenticateToken, requireAdmin, async (req, res) => {
  const { amount } = req.body;
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res.status(400).json({ success: false, message: "Valid non-negative amount is required" });
  }
  const user = getUserSessionData(req.params.id);
  user.availableBalance = parsedAmount;

  try {
    await db.query("UPDATE users SET available_balance=? WHERE id=?", [parsedAmount, req.params.id]);
  } catch (e) {}

  res.json({ success: true, message: `Updated balance for ${user.firstname} to ₹${user.availableBalance.toLocaleString('en-IN')}`, balance: user.availableBalance });
});

app.post('/api/admin/ipos', authenticateToken, requireAdmin, async (req, res) => {
  const newIpo = {
    id: `ipo-${Date.now().toString().slice(-6)}`,
    ...req.body,
    status: req.body.status || 'UPCOMING',
    manualStatusOverride: Boolean(req.body.status)
  };
  IN_MEMORY_IPOS.unshift(newIpo);
  await persistIpoDb(newIpo);
  await logAuditEvent({
    userId: req.user.id,
    action: 'IPO_CREATED',
    entityType: 'IPO',
    entityId: newIpo.id,
    ipAddress: getClientIp(req),
    metadata: { symbol: newIpo.symbol, status: newIpo.status }
  });
  res.json({ success: true, message: "New IPO added successfully", ipo: enrichIpoRecord(newIpo) });
});

app.put('/api/admin/ipos/:id', authenticateToken, requireAdmin, async (req, res) => {
  const index = IN_MEMORY_IPOS.findIndex(i => i.id === req.params.id);
  if (index === -1) return res.status(404).json({ success: false, message: "IPO not found" });
  IN_MEMORY_IPOS[index] = {
    ...IN_MEMORY_IPOS[index],
    ...req.body,
    manualStatusOverride: req.body.status ? true : IN_MEMORY_IPOS[index].manualStatusOverride
  };
  await persistIpoDb(IN_MEMORY_IPOS[index]);
  await logAuditEvent({
    userId: req.user.id,
    action: 'IPO_UPDATED',
    entityType: 'IPO',
    entityId: IN_MEMORY_IPOS[index].id,
    ipAddress: getClientIp(req),
    metadata: { status: IN_MEMORY_IPOS[index].status }
  });
  res.json({ success: true, message: "IPO updated successfully", ipo: enrichIpoRecord(IN_MEMORY_IPOS[index]) });
});

app.delete('/api/admin/ipos/:id', authenticateToken, requireAdmin, async (req, res) => {
  const index = IN_MEMORY_IPOS.findIndex(i => i.id === req.params.id);
  if (index === -1) return res.status(404).json({ success: false, message: "IPO not found" });
  const [removed] = IN_MEMORY_IPOS.splice(index, 1);
  await deleteIpoDb(req.params.id);
  await logAuditEvent({
    userId: req.user.id,
    action: 'IPO_DELETED',
    entityType: 'IPO',
    entityId: req.params.id,
    ipAddress: getClientIp(req),
    metadata: { company: removed.company }
  });
  res.json({ success: true, message: `Removed IPO: ${removed.company}` });
});

app.get('/api/admin/ipo-applications', authenticateToken, requireAdmin, (req, res) => {
  const apps = [];
  IN_MEMORY_USERS.forEach((u) => {
    (u.ipoApplications || []).forEach((a) => {
      apps.push({
        ...a,
        userId: u.id,
        userName: `${u.firstname} ${u.lastname}`.trim(),
        userEmail: u.email
      });
    });
  });
  res.json({ success: true, data: apps });
});

app.put('/api/admin/ipo-applications/:applicationNo', authenticateToken, requireAdmin, (req, res) => {
  const { status } = req.body;
  const targetNo = req.params.applicationNo;
  const nextStatus = String(status || '').toUpperCase();
  if (!['APPLIED', 'ALLOTTED', 'NOT_ALLOTTED'].includes(nextStatus)) {
    return res.status(400).json({ success: false, message: "Status must be APPLIED, ALLOTTED, or NOT_ALLOTTED" });
  }

  for (const u of IN_MEMORY_USERS) {
    const appItem = (u.ipoApplications || []).find(a => a.applicationNo === targetNo);
    if (appItem) {
      const prevStatus = appItem.status;
      appItem.status = nextStatus;
      if (nextStatus === 'ALLOTTED') {
        appItem.allottedShares = appItem.shares || 0;
        appItem.refundAmount = 0;
      } else if (nextStatus === 'NOT_ALLOTTED') {
        appItem.allottedShares = 0;
        appItem.refundAmount = appItem.totalAmount || 0;
        if (prevStatus !== 'NOT_ALLOTTED') {
          u.availableBalance = (u.availableBalance || 0) + (appItem.totalAmount || 0);
        }
      }
      return res.json({ success: true, message: `Application ${targetNo} marked ${nextStatus}`, application: appItem });
    }
  }
  return res.status(404).json({ success: false, message: "IPO application not found" });
});

app.get('/api/admin/orders', authenticateToken, requireAdmin, (req, res) => {
  const allOrders = [];
  IN_MEMORY_USERS.forEach(u => {
    if (u.id === ADMIN_ACCOUNT.id) return;
    (u.orders || []).forEach(o => {
      allOrders.push({ ...o, userName: `${u.firstname} ${u.lastname}`, userEmail: u.email });
    });
  });
  res.json({ success: true, data: allOrders });
});

// Announcements routes extracted into ./routes/announcements.js (DB-first with memory fallback)
app.use('/api', createAnnouncementsRouter({ memoryStore: IN_MEMORY_ANNOUNCEMENTS }));

app.post('/api/admin/personal/reset', authenticateToken, requireAdmin, (req, res) => {
  const requestedBalance = parseFloat(req.body?.initialBalance);
  const nextBalance =
    !isNaN(requestedBalance) && requestedBalance >= 0
      ? requestedBalance
      : ADMIN_ACCOUNT.availableBalance;

  const freshAdminSession = createDefaultSessionData(ADMIN_ACCOUNT.id, nextBalance);
  const existingIdx = IN_MEMORY_USERS.findIndex(u => u.id === ADMIN_ACCOUNT.id);
  if (existingIdx !== -1) {
    IN_MEMORY_USERS[existingIdx] = freshAdminSession;
  } else {
    IN_MEMORY_USERS.push(freshAdminSession);
  }

  return res.json({
    success: true,
    message: `Admin personal sandbox reset with ₹${nextBalance.toLocaleString('en-IN')} balance.`,
    availableBalance: freshAdminSession.availableBalance,
    holdingsCount: freshAdminSession.holdings.length,
    ordersCount: freshAdminSession.orders.length
  });
});

app.get('/api/admin/health-check', authenticateToken, requireAdmin, async (req, res) => {
  const checks = [];

  // 1. MySQL Database Connectivity
  const dbStart = Date.now();
  try {
    await db.query("SELECT 1 AS ok");
    const [countRows] = await db.query("SELECT COUNT(*) AS total FROM users");
    const dbUsersCount = countRows?.[0]?.total ?? 0;
    checks.push({
      id: 'database',
      name: 'MySQL Database',
      status: 'OK',
      latencyMs: Date.now() - dbStart,
      detail: `Connected (${dbUsersCount} registered user rows in MySQL)`
    });
  } catch (err) {
    checks.push({
      id: 'database',
      name: 'MySQL Database',
      status: 'WARN',
      latencyMs: Date.now() - dbStart,
      detail: `Using In-Memory Sandbox (${err.message})`
    });
  }

  // 2. Live Market Quote Feed (Yahoo Finance)
  const quoteStart = Date.now();
  try {
    const quote = await fetchYahooPrice('RELIANCE');
    checks.push({
      id: 'market_quotes',
      name: 'Live NSE/BSE Quote Feed',
      status: quote && quote.price > 0 ? 'OK' : 'WARN',
      latencyMs: Date.now() - quoteStart,
      detail: quote && quote.price > 0
        ? `RELIANCE live quote: ₹${quote.price.toLocaleString('en-IN')} (${quote.exchange || 'NSE'})`
        : 'Fallback prices active (live feed unavailable)'
    });
  } catch (err) {
    checks.push({
      id: 'market_quotes',
      name: 'Live NSE/BSE Quote Feed',
      status: 'WARN',
      latencyMs: Date.now() - quoteStart,
      detail: `Fallback active (${err.message})`
    });
  }

  // 3. Security Secrets Persistence Check (boolean status only — never exposes secrets)
  checks.push({
    id: 'jwt_secret',
    name: 'Session Secret (JWT_SECRET)',
    status: JWT_SECRET_IS_PERSISTENT ? 'OK' : 'WARN',
    latencyMs: 0,
    detail: JWT_SECRET_IS_PERSISTENT
      ? 'Configured via environment variable (sessions persist across redeploys)'
      : 'Not set in environment — ephemeral secret active (users are logged out on every redeploy!)'
  });
  checks.push({
    id: 'encryption_key',
    name: 'Broker Encryption (ENCRYPTION_KEY)',
    status: ENCRYPTION_KEY_IS_PERSISTENT ? 'OK' : 'WARN',
    latencyMs: 0,
    detail: ENCRYPTION_KEY_IS_PERSISTENT
      ? 'Configured via environment variable (AES-256-GCM persistent)'
      : 'Not set in environment — set ENCRYPTION_KEY for persistent broker sessions'
  });

  // 4. Equity Directory
  checks.push({
    id: 'equity_directory',
    name: 'NSE & BSE Equity Master',
    status: ALL_STOCKS_DIRECTORY.length > 0 ? 'OK' : 'FAIL',
    latencyMs: 0,
    detail: `${ALL_STOCKS_DIRECTORY.length.toLocaleString('en-IN')} equities loaded (${NSE_SYMBOL_SET.size} NSE, ${BSE_SYMBOL_SET.size} BSE)`
  });

  // 4. Live Financial News RSS
  const newsStart = Date.now();
  try {
    const newsItems = await fetchLiveIndianNews();
    checks.push({
      id: 'news_feed',
      name: 'Financial News RSS',
      status: Array.isArray(newsItems) && newsItems.length > 0 ? 'OK' : 'WARN',
      latencyMs: Date.now() - newsStart,
      detail: `${Array.isArray(newsItems) ? newsItems.length : 0} news stories available`
    });
  } catch (err) {
    checks.push({
      id: 'news_feed',
      name: 'Financial News RSS',
      status: 'WARN',
      latencyMs: Date.now() - newsStart,
      detail: `Using fallback headlines (${err.message})`
    });
  }

  // 5. IPO & Mutual Funds Catalogs
  checks.push({
    id: 'catalogs',
    name: 'IPO & Mutual Fund Catalogs',
    status: IN_MEMORY_IPOS.length > 0 && IN_MEMORY_MUTUAL_FUNDS.length > 0 ? 'OK' : 'WARN',
    latencyMs: 0,
    detail: `${IN_MEMORY_IPOS.length} IPOs & ${IN_MEMORY_MUTUAL_FUNDS.length} Mutual Funds active`
  });

  // 6. Payment & OTP Integrations (status only, never expose secrets)
  const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const hasSms = Boolean((process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) || process.env.FAST2SMS_API_KEY);
  checks.push({
    id: 'integrations',
    name: 'Payments & OTP Delivery',
    status: hasRazorpay ? 'OK' : 'WARN',
    latencyMs: 0,
    detail: `Razorpay: ${hasRazorpay ? 'Configured' : 'Simulated'} | Email OTP: ${hasSmtp ? 'SMTP Active' : 'Console/Test Mode'} | SMS OTP: ${hasSms ? 'Active' : 'Console/Test Mode'}`
  });

  // 7. Admin Personal Sandbox
  const adminSession = getUserSessionData(ADMIN_ACCOUNT.id);
  checks.push({
    id: 'admin_sandbox',
    name: 'Admin Personal Sandbox',
    status: 'OK',
    latencyMs: 0,
    detail: `Balance: ₹${Number(adminSession.availableBalance || 0).toLocaleString('en-IN')} | Holdings: ${(adminSession.holdings || []).length} | Orders: ${(adminSession.orders || []).length} | F&O: ${(adminSession.fnoPositions || []).length}`
  });

  return res.json({
    success: true,
    checkedAt: new Date().toISOString(),
    overallStatus: checks.some(c => c.status === 'FAIL') ? 'DEGRADED' : 'HEALTHY',
    checks
  });
});

// ============================================================
// 7. AI INSIGHTS & TRANSACTIONS
// ============================================================
app.get('/api/ai/insights', optionalAuthenticateToken, async (req, res) => {
  let portfolioMock = { holdings: [] };
  if (req.user) {
    const user = getUserSessionData(req.user.id);
    portfolioMock.holdings = (user.holdings || []).map(h => ({
      symbol: h.stock_name.replace('.NS', '').replace('.BO', ''),
      qty: parseInt(h.qty, 10)
    }));
  }
  const insights = generateAiInsights(portfolioMock, STOCKS_DATABASE);
  res.json({ success: true, ...insights });
});

app.get('/api/transactions', authenticateToken, async (req, res) => {
  const user = await syncUserBalanceAndTxnsFromDb(req.user.id);
  res.json({ success: true, data: user.transactions || [] });
});

// ============================================================
// 8. FUTURES & OPTIONS (F&O) TRADING TERMINAL
// ============================================================
app.get('/api/fno/underlyings', async (req, res) => {
  const enriched = await Promise.all(
    FNO_UNDERLYINGS.map(async (u) => {
      const live = await fetchYahooPrice(u.symbol);
      const fallbackSpot = getFallbackSpotPrice(u.symbol);
      return {
        ...u,
        spotPrice: live ? live.price : fallbackSpot,
        change: live ? live.change : 0,
        changePercent: live ? live.changePercent : 0
      };
    })
  );
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  res.json({ success: true, data: enriched });
});

app.get('/api/fno/chain', async (req, res) => {
  const symbol = decodeURIComponent(req.query.symbol || 'NIFTY 50').toUpperCase().trim();
  const expiry = req.query.expiry || '';
  const underlyingMeta = ALL_STOCKS_MAP.get(symbol) || (!symbol.includes('.') ? ALL_STOCKS_MAP.get(`${symbol}.BO`) : null);
  const live = await fetchYahooPrice(symbol);
  const spotPrice = live ? live.price : getFallbackSpotPrice(symbol);
  const data = buildOptionChain({ symbol, spotPrice, expiryLabel: expiry, underlyingMeta });
  res.json({ success: true, data });
});

app.post('/api/fno/estimate', (req, res) => {
  const { instrumentType = 'OPT', side = 'BUY', lots = 1, lotSize = 75, price = 100 } = req.body;
  const charges = calculateFnoCharges({ instrumentType, side, lots, lotSize, price });
  res.json({ success: true, data: charges });
});

app.get('/api/fno/positions', authenticateToken, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  const positions = user.fnoPositions || [];

  // Re-price open F&O positions against live spot / option chain
  const spotCache = {};
  const chainCache = {};
  const updatedPositions = [];

  for (const pos of positions) {
    if (!spotCache[pos.underlying]) {
      const live = await fetchYahooPrice(pos.underlying);
      spotCache[pos.underlying] = live ? live.price : getFallbackSpotPrice(pos.underlying);
    }
    const spot = spotCache[pos.underlying];
    const cacheKey = `${pos.underlying}_${pos.expiry}`;
    if (!chainCache[cacheKey]) {
      const meta = ALL_STOCKS_MAP.get(pos.underlying) || (!pos.underlying.includes('.') ? ALL_STOCKS_MAP.get(`${pos.underlying}.BO`) : null);
      chainCache[cacheKey] = buildOptionChain({ symbol: pos.underlying, spotPrice: spot, expiryLabel: pos.expiry, underlyingMeta: meta });
    }
    const chainData = chainCache[cacheKey];
    let currentLtp = pos.avgPrice;

    if (pos.instrumentType === 'FUT') {
      const fut = chainData.futures.find(f => f.expiry === pos.expiry) || chainData.futures[0];
      if (fut) currentLtp = fut.price;
    } else {
      const row = chainData.chain.find(r => r.strike === pos.strike);
      if (row) {
        currentLtp = pos.optionType === 'CE' ? row.ce.ltp : row.pe.ltp;
      }
    }

    const qty = pos.lots * pos.lotSize;
    const pnl = pos.side === 'BUY'
      ? (currentLtp - pos.avgPrice) * qty
      : (pos.avgPrice - currentLtp) * qty;

    updatedPositions.push({
      ...pos,
      currentLtp: parseFloat(currentLtp.toFixed(2)),
      pnl: parseFloat(pnl.toFixed(2))
    });
  }

  res.json({
    success: true,
    availableBalance: user.availableBalance,
    positions: updatedPositions,
    orders: user.fnoOrders || []
  });
});

app.post('/api/fno/order', authenticateToken, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  const {
    underlying,
    instrumentType = 'OPT', // OPT or FUT
    optionType = 'CE',      // CE or PE (when OPT)
    strike = 0,
    expiry,
    side = 'BUY',           // BUY or SELL
    lots = 1,
    lotSize = 75,
    price
  } = req.body;

  if (!underlying || !expiry || !lots || !price) {
    return res.status(400).json({ success: false, message: "Missing required F&O contract details" });
  }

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

  const charges = calculateFnoCharges({
    instrumentType,
    side,
    lots: numLots,
    lotSize: numLotSize,
    price: execPrice
  });

  if (!user.fnoPositions) user.fnoPositions = [];
  if (!user.fnoOrders) user.fnoOrders = [];

  // Check if user already holds an open position in the exact opposite side (square-off / partial close)
  const oppositeSide = side === 'BUY' ? 'SELL' : 'BUY';
  const oppIndex = user.fnoPositions.findIndex(p => p.contractKey === contractKey && p.side === oppositeSide);

  if (oppIndex >= 0) {
    const existing = user.fnoPositions[oppIndex];
    const closeLots = Math.min(existing.lots, numLots);
    const closedQty = closeLots * numLotSize;
    const realizedPnl = existing.side === 'BUY'
      ? (execPrice - existing.avgPrice) * closedQty
      : (existing.avgPrice - execPrice) * closedQty;

    const releasedMargin = (existing.marginBlocked / existing.lots) * closeLots;
    const netCredit = releasedMargin + realizedPnl - charges.totalCharges;

    user.availableBalance = parseFloat((user.availableBalance + netCredit).toFixed(2));
    existing.lots -= closeLots;
    existing.marginBlocked = parseFloat((existing.marginBlocked - releasedMargin).toFixed(2));

    if (existing.lots <= 0) {
      user.fnoPositions.splice(oppIndex, 1);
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
      lots: closeLots,
      lotSize: numLotSize,
      qty: closedQty,
      price: execPrice,
      charges: charges.totalCharges,
      realizedPnl: parseFloat(realizedPnl.toFixed(2)),
      status: 'EXECUTED'
    };
    user.fnoOrders.unshift(orderRecord);
  persistFnoPositionDb(userId, {
    symbol: orderRecord.underlying || orderRecord.symbol || contractLabel,
    instrumentType: orderRecord.optionType === 'FUT' ? 'FUT' : (orderRecord.optionType || 'CE'),
    strike: numStrike,
    expiry,
    side,
    lots: numLots,
    lotSize: numLotSize,
    avgPrice: execPrice,
    marginBlocked: charges.estimatedTotal,
    status: 'OPEN'
  }).catch(() => {});
    user.transactions.unshift({
      id: `TXN_FNO_${Date.now()}`,
      payment_id: orderRecord.id,
      payment_date: new Date().toISOString(),
      description: `F&O Square-Off (${side}) ${closeLots} Lot ${contractLabel} | P&L: ₹${realizedPnl.toFixed(2)}`,
      debit: netCredit < 0 ? Math.abs(netCredit) : 0,
      credit: netCredit >= 0 ? netCredit : 0,
      status: 'COMPLETED'
    });

    return res.json({
      success: true,
      message: `Squared off ${closeLots} lot(s) of ${contractLabel}. Realized P&L: ₹${realizedPnl.toFixed(2)}`,
      updatedBalance: user.availableBalance,
      order: orderRecord
    });
  }

  // Opening or adding to a position
  if (user.availableBalance < charges.estimatedTotal) {
    return res.status(400).json({
      success: false,
      message: `Insufficient margin/cash! Required ₹${charges.estimatedTotal.toLocaleString('en-IN')}, available ₹${user.availableBalance.toLocaleString('en-IN')}.`
    });
  }

  user.availableBalance = parseFloat((user.availableBalance - charges.estimatedTotal).toFixed(2));

  const existingSame = user.fnoPositions.find(p => p.contractKey === contractKey && p.side === side);
  if (existingSame) {
    const oldQty = existingSame.lots * existingSame.lotSize;
    const addQty = numLots * numLotSize;
    existingSame.avgPrice = parseFloat((((existingSame.avgPrice * oldQty) + (execPrice * addQty)) / (oldQty + addQty)).toFixed(2));
    existingSame.lots += numLots;
    existingSame.marginBlocked = parseFloat((existingSame.marginBlocked + charges.marginRequired).toFixed(2));
  } else {
    user.fnoPositions.push({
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
  user.fnoOrders.unshift(orderRecord);
  persistFnoPositionDb(userId, {
    symbol: orderRecord.underlying || orderRecord.symbol || contractLabel,
    instrumentType: orderRecord.optionType === 'FUT' ? 'FUT' : (orderRecord.optionType || 'CE'),
    strike: numStrike,
    expiry,
    side,
    lots: numLots,
    lotSize: numLotSize,
    avgPrice: execPrice,
    marginBlocked: charges.estimatedTotal,
    status: 'OPEN'
  }).catch(() => {});
  user.transactions.unshift({
    id: `TXN_FNO_${Date.now()}`,
    payment_id: orderRecord.id,
    payment_date: new Date().toISOString(),
    description: `F&O ${side} ${numLots} Lot (${charges.qty} Qty) ${contractLabel}`,
    debit: charges.estimatedTotal,
    credit: 0,
    status: 'COMPLETED'
  });

  res.json({
    success: true,
    message: `F&O Order Executed: ${side} ${numLots} Lot (${charges.qty} Qty) of ${contractLabel} @ ₹${execPrice}`,
    updatedBalance: user.availableBalance,
    order: orderRecord
  });
});

// ============================================================
// 9. LINKED BANK ACCOUNTS & RAZORPAY CHECKOUT
// ============================================================
app.get('/api/bank/accounts', authenticateToken, async (req, res) => {
  const user = await syncUserBalanceAndTxnsFromDb(req.user.id);
  res.json({
    success: true,
    availableBalance: user.availableBalance,
    accounts: user.bankAccounts || [],
    transactions: (user.transactions || []).slice(0, 20)
  });
});

app.post('/api/bank/accounts', authenticateToken, (req, res) => {
  const user = getUserSessionData(req.user.id);
  const { accountHolder, bankName, accountNumber, ifsc } = req.body;

  if (!accountHolder || !bankName || !accountNumber || !ifsc) {
    return res.status(400).json({ success: false, message: "All bank account fields are required." });
  }

  const cleanAcc = String(accountNumber).replace(/\s+/g, '');
  if (!/^\d{8,18}$/.test(cleanAcc)) {
    return res.status(400).json({ success: false, message: "Account number must be 8 to 18 digits." });
  }

  const cleanIfsc = String(ifsc).toUpperCase().trim();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc)) {
    return res.status(400).json({ success: false, message: "Invalid IFSC code format (e.g. HDFC0000240)." });
  }

  if (!user.bankAccounts) user.bankAccounts = [];
  user.bankAccounts.forEach(b => { b.isPrimary = false; });

  const maskedAccount = `XXXX-XXXX-${cleanAcc.slice(-4)}`;
  const newBank = {
    id: `BANK_${Date.now()}`,
    accountHolder: accountHolder.trim(),
    bankName: bankName.trim(),
    maskedAccount,
    ifsc: cleanIfsc,
    isPrimary: true,
    verified: true
  };
  user.bankAccounts.unshift(newBank);
  persistBankAccountDb(userId, newBank).catch(() => {});

  res.json({
    success: true,
    message: `Bank account ${newBank.bankName} (${maskedAccount}) linked & verified.`,
    account: newBank,
    accounts: user.bankAccounts
  });
});

app.delete('/api/bank/accounts/:id', authenticateToken, (req, res) => {
  const user = getUserSessionData(req.user.id);
  const id = req.params.id;
  if (!user.bankAccounts) user.bankAccounts = [];
  user.bankAccounts = user.bankAccounts.filter(b => b.id !== id);
  if (user.bankAccounts.length > 0 && !user.bankAccounts.some(b => b.isPrimary)) {
    user.bankAccounts[0].isPrimary = true;
  }
  res.json({ success: true, accounts: user.bankAccounts });
});

app.post('/api/razorpay/create-order', authenticateToken, async (req, res) => {
  const numAmt = parsePositiveAmount(req.body.amount, { min: 10, max: 10_000_000 });
  if (!numAmt) {
    return res.status(400).json({ success: false, message: "Razorpay deposit must be between ₹10 and ₹1,00,00,000." });
  }
  try {
    const data = await createRazorpayOrder({
      amountInr: numAmt,
      receipt: `finnexa_${req.user.id}_${Date.now()}`,
      userId: req.user.id
    });
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || "Unable to create Razorpay order." });
  }
});

app.post('/api/razorpay/verify', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, method = 'Razorpay UPI' } = req.body;

  if (!razorpay_order_id || !razorpay_payment_id) {
    return res.status(400).json({ success: false, message: "Razorpay order ID and payment ID are required." });
  }

  // Prevent replay of an already-processed payment
  if (isRazorpayPaymentUsed(razorpay_payment_id)) {
    return res.status(409).json({ success: false, message: "This payment has already been verified and credited." });
  }

  const isValid = verifyRazorpaySignature({ razorpay_order_id, razorpay_payment_id, razorpay_signature });
  if (!isValid) {
    return res.status(400).json({ success: false, message: "Razorpay signature verification failed." });
  }

  // Prefer server-recorded order amount and verify order ownership
  const serverOrder = getRazorpayOrder(razorpay_order_id);
  if (!serverOrder) {
    return res.status(400).json({ success: false, message: "Unknown or expired Razorpay order ID." });
  }
  if (serverOrder.userId !== null && String(serverOrder.userId) !== String(userId)) {
    return res.status(403).json({ success: false, message: "Order does not belong to the authenticated user." });
  }
  if (serverOrder.status === 'paid') {
    return res.status(409).json({ success: false, message: "This order has already been credited." });
  }

  const numAmt = Number(serverOrder.amountInr) || parsePositiveAmount(amount, { min: 10, max: 10_000_000 });
  if (!numAmt || numAmt <= 0) {
    return res.status(400).json({ success: false, message: "Valid deposit amount required." });
  }

  markRazorpayOrderPaid(razorpay_order_id, razorpay_payment_id);
  logAuditEvent({
    userId,
    action: 'RAZORPAY_CREDIT',
    entityType: 'RAZORPAY_ORDER',
    entityId: razorpay_order_id,
    ipAddress: getClientIp(req),
    metadata: { paymentId: razorpay_payment_id, amountInr: numAmt, method }
  }).catch(() => {});

  const user = getUserSessionData(userId);
  let finalBalance = parseFloat((user.availableBalance + numAmt).toFixed(2));
  if (!isAdminUserId(userId)) {
    let connection = null;
    try {
      connection = await db.getConnection();
      await connection.beginTransaction();
      await connection.query("SELECT available_balance FROM users WHERE id=? FOR UPDATE", [userId]);
      await connection.query("UPDATE users SET available_balance = available_balance + ? WHERE id=?", [numAmt, userId]);
      await connection.query(
        "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
        [numAmt, razorpay_payment_id, `Deposit via ${method}`, userId]
      );
      const [rows] = await connection.query("SELECT available_balance FROM users WHERE id=?", [userId]);
      if (rows && rows[0]) {
        finalBalance = parseFloat(rows[0].available_balance);
      }
      await connection.commit();
    } catch (err) {
      if (connection) {
        try { await connection.rollback(); } catch {}
      }
      logger.warn('Razorpay verify DB update failed, using in-memory fallback', { message: err.message });
    } finally {
      if (connection) connection.release();
    }
  }

  user.availableBalance = finalBalance;
  const txnId = razorpay_payment_id;
  user.transactions.unshift({
    id: txnId,
    payment_date: new Date().toISOString(),
    payment_id: txnId,
    description: `Deposit via ${method} (${razorpay_order_id})`,
    status: 'COMPLETED',
    debit: 0,
    credit: numAmt
  });

  res.json({
    success: true,
    message: `₹${numAmt.toLocaleString('en-IN')} added via ${method}.`,
    availableBalance: user.availableBalance
  });
});

// ============================================================
// 10. REAL BROKER API CONNECT (DHAN, UPSTOX, ZERODHA, ANGEL ONE)
// ============================================================
app.get('/api/broker/supported', (req, res) => {
  res.json({ success: true, data: SUPPORTED_BROKERS });
});

app.get('/api/broker/status', authenticateToken, (req, res) => {
  const user = getUserSessionData(req.user.id);
  const session = user.brokerSession;
  res.json({
    success: true,
    tradingMode: user.tradingMode || 'PAPER',
    connected: Boolean(session),
    broker: session ? {
      brokerId: session.brokerId,
      brokerName: session.brokerName,
      clientId: session.clientId || '',
      connectedAt: session.connectedAt,
      funds: session.lastFunds || null
    } : null
  });
});

app.post('/api/broker/connect', authenticateToken, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  const { brokerId, clientId = '', apiKey = '', accessToken = '' } = req.body;
  const upperBroker = (brokerId || '').toUpperCase().trim();
  const brokerMeta = SUPPORTED_BROKERS.find(b => b.id === upperBroker);

  if (!brokerMeta) {
    return res.status(400).json({ success: false, message: "Unsupported broker selected." });
  }
  if (!accessToken.trim()) {
    return res.status(400).json({ success: false, message: "Broker Access Token is required." });
  }

  const creds = {
    clientId: clientId.trim(),
    apiKey: apiKey.trim(),
    accessToken: accessToken.trim()
  };

  try {
    const funds = await fetchBrokerFunds(upperBroker, creds);
    user.brokerSession = {
      brokerId: upperBroker,
      brokerName: brokerMeta.name,
      clientId: creds.clientId,
      encryptedCreds: encryptObject(creds),
      lastFunds: funds,
      connectedAt: new Date().toISOString()
    };

    res.json({
      success: true,
      message: `Connected to ${brokerMeta.name} successfully! Live Available Margin: ₹${funds.availableBalance.toLocaleString('en-IN')}`,
      tradingMode: user.tradingMode || 'PAPER',
      broker: {
        brokerId: upperBroker,
        brokerName: brokerMeta.name,
        clientId: creds.clientId,
        connectedAt: user.brokerSession.connectedAt,
        funds
      }
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: `${brokerMeta.name} verification failed: ${err.message}`
    });
  }
});

app.post('/api/broker/mode', authenticateToken, (req, res) => {
  const user = getUserSessionData(req.user.id);
  const mode = (req.body.mode || 'PAPER').toUpperCase();
  if (mode === 'LIVE' && !user.brokerSession) {
    return res.status(400).json({
      success: false,
      message: "Connect a verified Indian Broker API first before enabling Live Real-Money mode."
    });
  }
  user.tradingMode = mode === 'LIVE' ? 'LIVE' : 'PAPER';
  res.json({
    success: true,
    tradingMode: user.tradingMode,
    message: user.tradingMode === 'LIVE'
      ? `LIVE BROKER MODE ACTIVE (${user.brokerSession.brokerName}) — Orders route to your real Demat account.`
      : 'Switched back to Paper Sandbox mode.'
  });
});

app.post('/api/broker/disconnect', authenticateToken, (req, res) => {
  const user = getUserSessionData(req.user.id);
  user.brokerSession = null;
  user.tradingMode = 'PAPER';
  res.json({ success: true, tradingMode: 'PAPER', message: "Broker disconnected. Paper mode restored." });
});

app.get('/api/broker/funds', authenticateToken, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  if (!user.brokerSession) {
    return res.status(400).json({ success: false, message: "No broker connected." });
  }
  try {
    const creds = user.brokerSession.encryptedCreds
      ? decryptObject(user.brokerSession.encryptedCreds)
      : user.brokerSession.creds;
    const funds = await fetchBrokerFunds(user.brokerSession.brokerId, creds);
    user.brokerSession.lastFunds = funds;
    res.json({ success: true, data: funds });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.get('/api/broker/holdings', authenticateToken, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  if (!user.brokerSession) {
    return res.status(400).json({ success: false, message: "No broker connected." });
  }
  try {
    const creds = user.brokerSession.encryptedCreds
      ? decryptObject(user.brokerSession.encryptedCreds)
      : user.brokerSession.creds;
    const holdings = await fetchBrokerHoldings(user.brokerSession.brokerId, creds);
    res.json({ success: true, data: holdings });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.post('/api/broker/order', authenticateToken, orderRateLimiter, async (req, res) => {
  const user = getUserSessionData(req.user.id);
  if (!user.brokerSession || user.tradingMode !== 'LIVE') {
    return res.status(400).json({
      success: false,
      message: "Live Broker mode is not active. Connect a broker and enable LIVE mode first."
    });
  }
  if (!req.body.confirmLive) {
    return res.status(400).json({
      success: false,
      message: "Explicit confirmation (confirmLive: true) is required for real-money broker orders."
    });
  }

  try {
    const creds = user.brokerSession.encryptedCreds
      ? decryptObject(user.brokerSession.encryptedCreds)
      : user.brokerSession.creds;
    const result = await placeBrokerOrder(user.brokerSession.brokerId, creds, req.body);
    res.json({
      success: true,
      message: `LIVE order sent to ${user.brokerSession.brokerName}! Broker Order ID: ${result.brokerOrderId || 'SUBMITTED'}`,
      ...result
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: `${user.brokerSession.brokerName} order failed: ${err.message}`
    });
  }
});

// === SERVE STATIC REACT FRONTEND FOR RENDER DEPLOYMENT ===
const clientDistPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientDistPath));

// Broker WebSocket feed adapter status (DHAN / UPSTOX / ZERODHA)
app.get('/api/broker/feed/status', (req, res) => {
  res.json({ success: true, ...getBrokerFeedStatus() });
});

// Same-origin cached stock logo proxy (SSRF-safe allowlist, bypasses browser ad-blockers)
app.use('/api/logo', logosRouter);

// Modular Phase 2 Routers: Trigger/GTT/SL Orders, Tax Report & Admin Audit Logs
app.use('/api/orders/triggers', orderRateLimiter, triggersRouter);
app.use('/api', createAnalyticsRouter({ getUserSessionData, stocksDatabase: STOCKS_DATABASE }));

// 404 handler for unknown API routes & centralized error handler
app.use('/api/*', (req, res) => {
  res.status(404).json({ success: false, message: `API route not found: ${req.method} ${req.originalUrl}` });
});
app.use(errorHandler);

app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(clientDistPath, 'index.html'));
  }
});

if (require.main === module) {
  // Prevent unhandled errors from crashing the background API server
  process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception caught by server safety handler', { message: err?.message || String(err) });
  });

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection caught by server safety handler', { message: reason?.message || String(reason) });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    logger.info(`Indian Stock Market Trading Server listening on 0.0.0.0:${PORT}`, {
      env: NODE_ENV,
      version: APP_VERSION
    });
    // Best-effort idempotent schema sync (safe no-op if DB is offline)
    ensureExtendedSchema().catch(() => {});
  });

  const gracefulShutdown = (signal) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    if (stockRefreshTimer) clearInterval(stockRefreshTimer);
    if (sipSchedulerTimer) clearInterval(sipSchedulerTimer);
    server.close(async () => {
      await db.closePool();
      process.exit(0);
    });
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    if (forceExit.unref) forceExit.unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

module.exports = app;

