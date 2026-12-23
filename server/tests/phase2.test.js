const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
const { JWT_SECRET, ADMIN_EMAIL } = require('../config/env');
const {
  createTriggerOrder,
  listTriggerOrders,
  cancelTriggerOrder,
  evaluateTriggersAgainstPrices,
  resetTriggerStoreForTests
} = require('../services/orderTriggers');
const { computeTaxReport } = require('../services/taxReportService');
const { logAuditEvent, getAuditLogs } = require('../services/auditService');
const app = require('../server');

let server;
let baseUrl;
let userToken;
let adminToken;

test.before(async () => {
  resetTriggerStoreForTests();
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
  userToken = jwt.sign(
    { id: 888001, email: 'p2user@finnexa.in', name: 'Phase 2 User', role: 'user' },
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

test('orderTriggers creates, evaluates, triggers on matching tick, and cancels', () => {
  resetTriggerStoreForTests();
  const sl = createTriggerOrder({
    userId: 101,
    symbol: 'RELIANCE.NS',
    side: 'SELL',
    triggerType: 'STOP_LOSS',
    triggerPrice: 2800,
    qty: 5
  });
  assert.equal(sl.condition, 'LTE');
  assert.equal(sl.status, 'ACTIVE');

  // Price above SL should NOT trigger
  const miss = evaluateTriggersAgainstPrices([{ symbol: 'RELIANCE', price: 2850 }]);
  assert.equal(miss.length, 0);
  assert.equal(listTriggerOrders(101)[0].status, 'ACTIVE');

  // Price crossing <= SL triggers order
  const hits = evaluateTriggersAgainstPrices([{ symbol: 'RELIANCE', price: 2795 }]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].status, 'TRIGGERED');
  assert.equal(hits[0].triggeredPrice, 2795);

  // Cancel active GTT order
  const gtt = createTriggerOrder({
    userId: 101,
    symbol: 'TCS',
    side: 'BUY',
    triggerType: 'GTT',
    triggerPrice: 3500,
    qty: 2
  });
  const cancelled = cancelTriggerOrder(101, gtt.id);
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(cancelTriggerOrder(999, gtt.id), null);
});

test('computeTaxReport classifies STCG vs LTCG and applies ₹1.25L exemption', () => {
  const now = new Date('2026-12-23T00:00:00Z');
  const holdings = [
    { symbol: 'RELIANCE', qty: 10, avgPrice: 2000, purchase_date: '2026-09-01' }, // STCG (+10,000)
    { symbol: 'TCS', qty: 100, avgPrice: 2000, purchase_date: '2024-01-01' } // LTCG (+200,000)
  ];
  const stocks = [
    { symbol: 'RELIANCE.NS', price: 3000 },
    { symbol: 'TCS.NS', price: 4000 }
  ];
  const report = computeTaxReport(holdings, stocks, now);
  assert.equal(report.summary.unrealizedStcg, 10000);
  assert.equal(report.summary.unrealizedLtcg, 200000);
  // 20% of 10,000 = 2,000
  assert.equal(report.summary.estimatedStcgTax, 2000);
  // 12.5% of (200,000 - 125,000 = 75,000) = 9,375
  assert.equal(report.summary.estimatedLtcgTax, 9375);
  assert.equal(report.summary.estimatedTotalTax, 11375);
});

test('auditService captures events in memory ring buffer', async () => {
  await logAuditEvent({
    userId: 888001,
    action: 'TEST_PHASE2_EVENT',
    entityType: 'SYSTEM',
    entityId: 'p2-check'
  });
  const result = await getAuditLogs({ action: 'TEST_PHASE2_EVENT', limit: 10 });
  assert.ok(result.logs.length >= 1);
  assert.equal(result.logs[0].action, 'TEST_PHASE2_EVENT');
});

test('HTTP /api/orders/triggers full lifecycle (create, list, cancel)', async () => {
  const unauth = await fetch(`${baseUrl}/api/orders/triggers`);
  assert.equal(unauth.status, 401);

  const createRes = await fetch(`${baseUrl}/api/orders/triggers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
    body: JSON.stringify({
      symbol: 'INFY',
      side: 'SELL',
      triggerType: 'TARGET',
      triggerPrice: 2100,
      qty: 4
    })
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.success, true);

  const listRes = await fetch(`${baseUrl}/api/orders/triggers`, {
    headers: { Authorization: `Bearer ${userToken}` }
  });
  const listed = await listRes.json();
  assert.ok(listed.data.some((o) => o.id === created.data.id));

  const delRes = await fetch(`${baseUrl}/api/orders/triggers/${created.data.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${userToken}` }
  });
  assert.equal(delRes.status, 200);
  const deleted = await delRes.json();
  assert.equal(deleted.data.status, 'CANCELLED');
});

test('HTTP /api/portfolio/tax-report & /api/admin/audit-logs access control', async () => {
  const taxRes = await fetch(`${baseUrl}/api/portfolio/tax-report`, {
    headers: { Authorization: `Bearer ${userToken}` }
  });
  assert.equal(taxRes.status, 200);
  const taxJson = await taxRes.json();
  assert.equal(taxJson.success, true);
  assert.ok(taxJson.summary);

  const userAudit = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${userToken}` }
  });
  assert.equal(userAudit.status, 403);

  const adminAudit = await fetch(`${baseUrl}/api/admin/audit-logs`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(adminAudit.status, 200);
  const adminJson = await adminAudit.json();
  assert.equal(adminJson.success, true);
  assert.ok(Array.isArray(adminJson.logs));
});
