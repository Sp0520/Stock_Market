const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
const { JWT_SECRET } = require('../config/env');
const app = require('../server');

let server;
let baseUrl;
let userToken;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
  userToken = jwt.sign(
    { id: 777001, email: 'tester@finnexa.in', name: 'Test User', role: 'user' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /api/health returns security headers, status ok, and marketStatus', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('x-powered-by'), null);

  const json = await res.json();
  assert.equal(json.success, true);
  assert.equal(json.status, 'ok');
  assert.ok(json.marketStatus && typeof json.marketStatus.isOpen === 'boolean');
});

test('GET /api/unknown-route returns JSON 404 instead of hanging', async () => {
  const res = await fetch(`${baseUrl}/api/this-route-does-not-exist`);
  assert.equal(res.status, 404);
  const json = await res.json();
  assert.equal(json.success, false);
});

test('Protected endpoints reject unauthenticated requests with 401', async () => {
  const me = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(me.status, 401);

  const order = await fetch(`${baseUrl}/api/orders/place`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ symbol: 'RELIANCE', type: 'BUY', qty: 1 })
  });
  assert.equal(order.status, 401);
});

test('GET /api/sip handles anonymous and invalid bearer tokens safely', async () => {
  const anon = await fetch(`${baseUrl}/api/sip`);
  assert.equal(anon.status, 200);
  const anonJson = await anon.json();
  assert.deepEqual(anonJson.data, []);

  const bad = await fetch(`${baseUrl}/api/sip`, {
    headers: { Authorization: 'Bearer invalid.jwt.token' }
  });
  assert.equal(bad.status, 401);
});

test('POST /api/orders/place rejects decimal quantities cleanly', async () => {
  const res = await fetch(`${baseUrl}/api/orders/place`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({ symbol: 'RELIANCE', type: 'buy', orderCategory: 'LIMIT', qty: 1.5, price: 2800 })
  });
  assert.equal(res.status, 400);
  const json = await res.json();
  assert.match(json.message, /whole number/i);
});

test('POST /api/funds/deposit and /withdraw validate positive amount bounds', async () => {
  const dep = await fetch(`${baseUrl}/api/funds/deposit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({ amount: -100, method: 'UPI' })
  });
  assert.equal(dep.status, 400);

  const wit = await fetch(`${baseUrl}/api/funds/withdraw`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({ amount: 0 })
  });
  assert.equal(wit.status, 400);
});

test('Razorpay create-order + verify uses server amount and blocks replay attacks', async () => {
  const createRes = await fetch(`${baseUrl}/api/razorpay/create-order`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({ amount: 500 })
  });
  assert.equal(createRes.status, 200);
  const created = await createRes.json();
  assert.equal(created.success, true);
  assert.ok(created.order?.id);

  // Attempt verify claiming tampered amount=999999; server MUST credit only ₹500
  const payId = `pay_sbx_${Date.now()}`;
  const verifyRes = await fetch(`${baseUrl}/api/razorpay/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({
      razorpay_order_id: created.order.id,
      razorpay_payment_id: payId,
      razorpay_signature: 'sandbox',
      amount: 999999
    })
  });
  assert.equal(verifyRes.status, 200);
  const verified = await verifyRes.json();
  assert.equal(verified.success, true);
  assert.match(verified.message, /₹500/);

  // Replay exact same payment ID -> MUST return 409 Conflict
  const replayRes = await fetch(`${baseUrl}/api/razorpay/verify`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${userToken}`
    },
    body: JSON.stringify({
      razorpay_order_id: created.order.id,
      razorpay_payment_id: payId,
      razorpay_signature: 'sandbox',
      amount: 500
    })
  });
  assert.equal(replayRes.status, 409);
});

test('GET /api/ai/insights returns dynamic portfolioHealth analysis', async () => {
  const res = await fetch(`${baseUrl}/api/ai/insights`, {
    headers: { Authorization: `Bearer ${userToken}` }
  });
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.equal(json.isDynamic, true);
  assert.ok(json.portfolioHealth && Array.isArray(json.portfolioHealth.sectorBreakdown));
});

test('GET /api/stream/market streams valid SSE tick snapshot', async () => {
  const controller = new AbortController();
  const res = await fetch(`${baseUrl}/api/stream/market`, { signal: controller.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);

  const reader = res.body.getReader();
  const { value } = await reader.read();
  const text = new TextDecoder().decode(value);
  assert.match(text, /event: tick/);
  assert.match(text, /"marketStatus"/);
  controller.abort();
});
