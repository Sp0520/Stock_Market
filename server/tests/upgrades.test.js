process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'upgrades_test_jwt_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const {
  createPriceAlert,
  listPriceAlerts,
  deletePriceAlert,
  resetPriceAlert,
  evaluatePriceAlertsForQuotes
} = require('../services/alertService');
const {
  runBacktest,
  generateDeterministicCandles
} = require('../services/backtestEngine');
const { parseHoldingsCsv } = require('../routes/portfolioImport');
const { runMigrations } = require('../db/migrate');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeAuthToken(user = { id: 9001, email: 'sneh@finnexa.in', role: 'admin' }) {
  return jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test('alertService creates, evaluates, resets, and deletes price alerts', () => {
  const userId = 'test_user_alerts_1';
  const a1 = createPriceAlert({ userId, symbol: 'RELIANCE.NS', condition: 'ABOVE', targetPrice: 2500 });
  const a2 = createPriceAlert({ userId, symbol: 'TCS', condition: 'BELOW', targetPrice: 3800 });

  assert.equal(a1.symbol, 'RELIANCE');
  assert.equal(listPriceAlerts(userId).length, 2);

  // Price not yet hit
  const firedNone = evaluatePriceAlertsForQuotes({ RELIANCE: 2450, TCS: 3900 });
  assert.equal(firedNone.length, 0);

  // Trigger RELIANCE ABOVE 2500
  const firedOne = evaluatePriceAlertsForQuotes({ RELIANCE: 2510, TCS: 3850 });
  assert.equal(firedOne.length, 1);
  assert.equal(firedOne[0].id, a1.id);
  assert.equal(firedOne[0].triggered, true);
  assert.equal(firedOne[0].triggeredPrice, 2510);

  // Reset and re-verify
  const reset = resetPriceAlert(userId, a1.id);
  assert.equal(reset.triggered, false);
  assert.equal(reset.triggeredAt, null);

  // Cleanup
  assert.ok(deletePriceAlert(userId, a1.id));
  assert.ok(deletePriceAlert(userId, a2.id));
  assert.equal(listPriceAlerts(userId).length, 0);
});

test('HTTP /api/alerts enforces auth and supports CRUD', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const unauth = await fetch(`${baseUrl}/api/alerts`);
    assert.equal(unauth.status, 401);

    const token = makeAuthToken({ id: 777, email: 'alerts@test.in', role: 'user' });
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    const createRes = await fetch(`${baseUrl}/api/alerts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ symbol: 'INFY', condition: 'ABOVE', targetPrice: 1650 })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.success, true);
    assert.equal(created.data.symbol, 'INFY');

    const listRes = await fetch(`${baseUrl}/api/alerts`, { headers });
    const listJson = await listRes.json();
    assert.equal(listJson.success, true);
    assert.ok(listJson.data.some((a) => a.id === created.data.id));

    const delRes = await fetch(`${baseUrl}/api/alerts/${created.data.id}`, {
      method: 'DELETE',
      headers
    });
    assert.equal(delRes.status, 200);
  } finally {
    server.close();
  }
});

test('backtestEngine runs all 4 strategies and rejects invalid strategies', () => {
  const candles = generateDeterministicCandles(1500, 180);
  for (const strategy of ['SMA_CROSS', 'EMA_CROSS', 'RSI_MEAN_REVERSION', 'MACD_SIGNAL']) {
    const res = runBacktest({ candles, strategy, initialCapital: 100000 });
    assert.equal(res.strategy, strategy);
    assert.equal(res.candlesTested, 180);
    assert.ok(Number.isFinite(res.finalCapital));
    assert.ok(Number.isFinite(res.maxDrawdownPct));
    assert.ok(Array.isArray(res.equityCurve) && res.equityCurve.length > 0);
  }

  assert.throws(() => runBacktest({ candles, strategy: 'INVALID_STRAT' }), /Unsupported strategy/);
});

test('HTTP POST /api/backtest returns strategy metrics', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/backtest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: 'RELIANCE', strategy: 'SMA_CROSS', initialCapital: 100000, days: 120 })
    });
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.equal(json.symbol, 'RELIANCE');
    assert.equal(json.data.strategy, 'SMA_CROSS');
  } finally {
    server.close();
  }
});

test('parseHoldingsCsv parses valid rows, strips exchange suffixes, and skips invalid rows', () => {
  const csv = `Symbol,Qty,AvgPrice
RELIANCE.NS,10,2480.50
TCS-EQ,5,3890
BADROW,abc,100`;
  const { holdings, skipped } = parseHoldingsCsv(csv);
  assert.equal(holdings.length, 2);
  assert.deepEqual(holdings[0], { symbol: 'RELIANCE', qty: 10, avgPrice: 2480.5 });
  assert.deepEqual(holdings[1], { symbol: 'TCS', qty: 5, avgPrice: 3890 });
  assert.equal(skipped.length, 1);
});

test('runMigrations skips cleanly when DB is disabled', async () => {
  const res = await runMigrations();
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'DB_DISABLED');
});
