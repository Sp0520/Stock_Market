const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
const { JWT_SECRET, ADMIN_EMAIL } = require('../config/env');
const { computeEquityCurve } = require('../services/equityCurveService');
const { listAnnouncementsDb } = require('../services/dataRepo');
const { getObservabilitySnapshot } = require('../middleware/observability');
const app = require('../server');

let server;
let baseUrl;
let userToken;
let adminToken;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  userToken = jwt.sign(
    { id: 999001, email: 'p4user@finnexa.in', name: 'P4 User', role: 'user' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
  adminToken = jwt.sign(
    { id: 9001, email: ADMIN_EMAIL, name: 'Admin', role: 'admin' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('computeEquityCurve returns deterministic curve, drawdown, alpha, and Sharpe', () => {
  const holdings = [
    { symbol: 'RELIANCE', qty: 10, avgPrice: 2500 },
    { symbol: 'TCS', qty: 5, avgPrice: 3500 }
  ];
  const stocks = [
    { symbol: 'RELIANCE.NS', price: 2900 },
    { symbol: 'TCS.NS', price: 4100 }
  ];
  const r1 = computeEquityCurve({ holdings, stocksDatabase: stocks, points: 30 });
  const r2 = computeEquityCurve({ holdings, stocksDatabase: stocks, points: 30 });

  assert.equal(r1.curve.length, 30);
  assert.deepEqual(r1.summary, r2.summary); // deterministic
  assert.equal(r1.summary.startValue, 42500);
  assert.equal(r1.summary.currentValue, 49500);
  assert.ok(r1.summary.totalReturnPct > 15);
  assert.ok(r1.summary.maxDrawdownPct >= 0);
  assert.equal(r1.summary.isSimulatedBaseline, false);
});

test('dataRepo listAnnouncementsDb falls back gracefully when DB is offline', async () => {
  const fallback = [{ id: 1, title: 'Test Notice', message: 'Hello' }];
  const res = await listAnnouncementsDb(fallback);
  assert.ok(['MYSQL', 'MEMORY'].includes(res.source));
  assert.ok(Array.isArray(res.data));
});

test('GET /api/health returns X-Request-Id and live observability metrics', async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    headers: { 'X-Request-Id': 'req-phase4-check' }
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-request-id'), 'req-phase4-check');

  const json = await res.json();
  assert.ok(json.metrics);
  assert.ok(json.metrics.totalRequests >= 0);
  assert.ok(getObservabilitySnapshot().totalRequests >= 1);
});

test('GET /api/portfolio/performance requires auth and returns equity curve', async () => {
  const unauth = await fetch(`${baseUrl}/api/portfolio/performance`);
  assert.equal(unauth.status, 401);

  const authRes = await fetch(`${baseUrl}/api/portfolio/performance?days=20`, {
    headers: { Authorization: `Bearer ${userToken}` }
  });
  assert.equal(authRes.status, 200);
  const json = await authRes.json();
  assert.equal(json.success, true);
  assert.equal(json.curve.length, 20);
  assert.ok(typeof json.summary.maxDrawdownPct === 'number');
});

test('Announcements modular router enforces admin RBAC for create/delete', async () => {
  const pub = await fetch(`${baseUrl}/api/announcements`);
  assert.equal(pub.status, 200);

  const forbid = await fetch(`${baseUrl}/api/admin/announcements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
    body: JSON.stringify({ title: 'Hack', message: 'Nope' })
  });
  assert.equal(forbid.status, 403);

  const created = await fetch(`${baseUrl}/api/admin/announcements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ title: 'Phase 4 Test Notice', message: 'Testing modular router', category: 'INFO' })
  });
  assert.equal(created.status, 201);
  const cJson = await created.json();
  assert.equal(cJson.success, true);

  const del = await fetch(`${baseUrl}/api/admin/announcements/${cJson.data.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(del.status, 200);
});
