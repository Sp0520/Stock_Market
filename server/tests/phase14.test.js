process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase14_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const app = require('../server');

const ROOT = path.resolve(__dirname, '../..');

function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function reqJson(base, urlPath, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: res.status, json: await res.json() };
}

test('Phase 14 modular routers, frontend API modules, and architecture doc exist', () => {
  for (const rel of [
    'server/routes/news.js',
    'server/routes/fno.js',
    'server/routes/broker.js',
    'client/src/services/api/news.js',
    'client/src/services/api/broker.js',
    'docs/ARCHITECTURE.md'
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Missing ${rel}`);
  }

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
  assert.match(serverSrc, /createNewsRouter/);
  assert.match(serverSrc, /createFnoRouter/);
  assert.match(serverSrc, /createBrokerRouter/);

  const apiIndex = fs.readFileSync(path.join(ROOT, 'client/src/services/api/index.js'), 'utf8');
  assert.match(apiIndex, /'\.\/news\.js'/);
  assert.match(apiIndex, /'\.\/broker\.js'/);
});

test('Phase 14 news, F&O, and broker endpoints respond cleanly', async () => {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  try {
    const news = await reqJson(base, '/api/news');
    assert.equal(news.status, 200);
    assert.equal(news.json.success, true);
    assert.equal(Array.isArray(news.json.news), true);
    assert.equal(Array.isArray(news.json.corporateActions), true);

    const liveNews = await reqJson(base, '/api/news/live');
    assert.equal(liveNews.status, 200);
    assert.equal(Array.isArray(liveNews.json.data), true);

    const underlyings = await reqJson(base, '/api/fno/underlyings');
    assert.equal(underlyings.status, 200);
    assert.ok(Array.isArray(underlyings.json.data) && underlyings.json.data.length > 0);

    const chain = await reqJson(base, '/api/fno/chain?symbol=NIFTY');
    assert.equal(chain.status, 200);
    assert.ok(chain.json.data && Array.isArray(chain.json.data.chain));

    const brokers = await reqJson(base, '/api/broker/supported');
    assert.equal(brokers.status, 200);
    const ids = brokers.json.data.map((b) => b.id);
    for (const id of ['DHAN', 'UPSTOX', 'ZERODHA', 'ANGELONE']) {
      assert.ok(ids.includes(id), `Expected supported broker ${id}`);
    }

    const feed = await reqJson(base, '/api/broker/feed/status');
    assert.equal(feed.status, 200);
    assert.ok(feed.json.supportedBrokers.includes('DHAN'));
    assert.ok(feed.json.supportedBrokers.includes('UPSTOX'));
    assert.ok(feed.json.supportedBrokers.includes('ZERODHA'));
  } finally {
    server.close();
  }
});

test('F&O open and square-off round-trip succeeds without userId ReferenceError', async () => {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const token = jwt.sign(
    { id: 99140, email: 'fno.phase14@investor.in', name: 'FNO Tester', role: 'user' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  try {
    const resetRes = await reqJson(base, '/api/portfolio/reset', { method: 'POST', token });
    assert.equal(resetRes.status, 200);

    // Open 2 lots BUY CE
    const openRes = await reqJson(base, '/api/fno/order', {
      method: 'POST',
      token,
      body: {
        underlying: 'NIFTY 50',
        instrumentType: 'OPT',
        optionType: 'CE',
        strike: 24000,
        expiry: '27 Dec 2026',
        side: 'BUY',
        lots: 2,
        lotSize: 25,
        price: 100
      }
    });
    assert.equal(openRes.status, 200, openRes.json.message);
    assert.equal(openRes.json.success, true);

    // Partial square-off 1 lot SELL CE
    const partialRes = await reqJson(base, '/api/fno/order', {
      method: 'POST',
      token,
      body: {
        underlying: 'NIFTY 50',
        instrumentType: 'OPT',
        optionType: 'CE',
        strike: 24000,
        expiry: '27 Dec 2026',
        side: 'SELL',
        lots: 1,
        lotSize: 25,
        price: 120
      }
    });
    assert.equal(partialRes.status, 200, partialRes.json.message);
    assert.equal(partialRes.json.order.realizedPnl, 500);

    // Full square-off remaining 1 lot SELL CE
    const closeRes = await reqJson(base, '/api/fno/order', {
      method: 'POST',
      token,
      body: {
        underlying: 'NIFTY 50',
        instrumentType: 'OPT',
        optionType: 'CE',
        strike: 24000,
        expiry: '27 Dec 2026',
        side: 'SELL',
        lots: 1,
        lotSize: 25,
        price: 110
      }
    });
    assert.equal(closeRes.status, 200, closeRes.json.message);
    assert.equal(closeRes.json.order.realizedPnl, 250);

    const positionsRes = await reqJson(base, '/api/fno/positions', { token });
    assert.equal(positionsRes.status, 200);
    assert.equal(positionsRes.json.positions.length, 0);
  } finally {
    server.close();
  }
});
