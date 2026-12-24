process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase16_test_jwt_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const db = require('../config/db');
const { resolveSecret } = require('../config/env');
const { revokeToken, clearRevokedTokensForTests } = require('../utils/tokenRevocation');
const { issueSseTicket, consumeSseTicket, clearSseTicketsForTests } = require('../utils/sseTickets');
const {
  createChallenge,
  verifyChallengePersistent,
  clearOtpStoreForTests
} = require('../utils/otpStore');
const {
  createTriggerOrder,
  evaluateTriggersAgainstPrices,
  registerTriggerExecutor,
  resetTriggerStoreForTests
} = require('../services/orderTriggers');
const { computeTaxReport } = require('../services/taxReportService');
const dataRepo = require('../services/dataRepo');

test('db is cleanly disabled by default in NODE_ENV=test', async () => {
  assert.equal(db.isDisabled, true);
  await assert.rejects(() => db.query('SELECT 1'), /DB_DISABLED/);
});

test('resolveSecret throws when STRICT_ENV=true in production without strong secret', () => {
  const prev = process.env.TEST_STRICT_SECRET;
  delete process.env.TEST_STRICT_SECRET;
  assert.throws(
    () => resolveSecret('TEST_STRICT_SECRET', 'dev_fallback', { strict: true, isProduction: true }),
    /STRICT_ENV=true/
  );
  process.env.TEST_STRICT_SECRET = 'admin123';
  assert.throws(
    () => resolveSecret('TEST_STRICT_SECRET', 'dev_fallback', { strict: true, isProduction: true }),
    /STRICT_ENV=true/
  );
  if (prev === undefined) delete process.env.TEST_STRICT_SECRET;
  else process.env.TEST_STRICT_SECRET = prev;
});

test('sseTickets are opaque, single-use, and expire cleanly', () => {
  clearSseTicketsForTests();
  const { ticket, expiresInSec } = issueSseTicket(42, { ttlMs: 5000 });
  assert.ok(ticket && ticket.length >= 20);
  assert.equal(expiresInSec, 5);
  assert.equal(consumeSseTicket(ticket), 42);
  // Single-use: second read must return null
  assert.equal(consumeSseTicket(ticket), null);

  const expired = issueSseTicket(99, { ttlMs: -10 });
  assert.equal(consumeSseTicket(expired.ticket), null);
});

test('POST /api/stream/ticket requires auth and issues short-lived ticket', async () => {
  clearRevokedTokensForTests();
  clearSseTicketsForTests();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const unauth = await fetch(`${baseUrl}/api/stream/ticket`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const token = jwt.sign(
      { id: 777, email: 'user@example.com', role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const ok = await fetch(`${baseUrl}/api/stream/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(ok.status, 200);
    const json = await ok.json();
    assert.equal(json.success, true);
    assert.ok(typeof json.ticket === 'string' && json.ticket.length >= 20);
    assert.equal(consumeSseTicket(json.ticket), 777);

    // Revoked JWT must not receive new SSE tickets
    revokeToken(token, Math.floor(Date.now() / 1000) + 3600);
    const revokedRes = await fetch(`${baseUrl}/api/stream/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(revokedRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('GET /api/stream/market emits immediate tick and ignores invalid ticket cleanly', async () => {
  const server = app.listen(0);
  const { port } = server.address();
  try {
    const body = await new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}/api/stream/market?ticket=invalid_ticket`, (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk.toString();
          if (data.includes('\n\n')) {
            req.destroy();
            resolve({ status: res.statusCode, headers: res.headers, body: data });
          }
        });
      });
      req.on('error', (err) => {
        if (err.code !== 'ECONNRESET') reject(err);
      });
    });
    assert.equal(body.status, 200);
    assert.ok(body.headers['content-type'].includes('text/event-stream'));
    assert.ok(body.body.includes('event: tick'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('verifyChallengePersistent verifies OTP in memory and falls back cleanly when absent', async () => {
  clearOtpStoreForTests();
  const created = createChallenge('LOGIN', 'test@finnexa.in');
  assert.equal(created.cooldown, false);
  const wrong = await verifyChallengePersistent('LOGIN', 'test@finnexa.in', '000000');
  assert.equal(wrong.ok, false);
  const ok = await verifyChallengePersistent('LOGIN', 'test@finnexa.in', created.otp);
  assert.equal(ok.ok, true);
  const replay = await verifyChallengePersistent('LOGIN', 'test@finnexa.in', created.otp);
  assert.equal(replay.ok, false);
});

test('TRAILING_SL ratchets trigger upward on price gains and fires on pullback', async () => {
  resetTriggerStoreForTests();
  const executed = [];
  registerTriggerExecutor(async (order) => {
    executed.push(order);
    return { executed: true, orderId: 'ORD_AUTO_1', message: 'Paper auto-executed' };
  });

  const order = createTriggerOrder({
    userId: 101,
    symbol: 'INFY',
    side: 'SELL',
    triggerType: 'TRAILING_SL',
    triggerPrice: 1400,
    trailPercent: 5,
    qty: 4
  });
  assert.equal(order.condition, 'LTE');
  assert.equal(order.trailPercent, 5);

  // Price rallies to 1600 -> trailing SL ratchets to 1520 (95% of 1600)
  let hits = evaluateTriggersAgainstPrices([{ symbol: 'INFY', price: 1600 }]);
  assert.equal(hits.length, 0);
  assert.equal(order.watermarkPrice, 1600);
  assert.equal(order.triggerPrice, 1520);

  // Price drops slightly to 1550 -> watermark stays 1600, trigger stays 1520
  hits = evaluateTriggersAgainstPrices([{ symbol: 'INFY', price: 1550 }]);
  assert.equal(hits.length, 0);
  assert.equal(order.triggerPrice, 1520);

  // Price drops to 1515 -> triggers and invokes auto-executor
  hits = evaluateTriggersAgainstPrices([{ symbol: 'INFY', price: 1515 }]);
  assert.equal(hits.length, 1);
  assert.equal(order.status, 'TRIGGERED');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(executed.length, 1);
  assert.equal(order.executionStatus, 'EXECUTED');
  assert.equal(order.executionOrderId, 'ORD_AUTO_1');
});

test('computeTaxReport computes taxLossHarvesting offsets accurately', () => {
  const now = new Date('2026-12-24T00:00:00Z');
  const holdings = [
    { symbol: 'WIN_ST', qty: 10, avgPrice: 100, purchase_date: '2026-10-01' }, // +1000 STCG
    { symbol: 'LOSS_ST', qty: 10, avgPrice: 200, purchase_date: '2026-10-01' } // -400 ST loss
  ];
  const stocks = [
    { symbol: 'WIN_ST', price: 200 },
    { symbol: 'LOSS_ST', price: 160 }
  ];
  const report = computeTaxReport(holdings, stocks, now);
  assert.ok(report.taxLossHarvesting);
  assert.equal(report.taxLossHarvesting.harvestableStLoss, 400);
  assert.equal(report.taxLossHarvesting.harvestableLtLoss, 0);
  assert.equal(report.taxLossHarvesting.estimatedTaxSavings, 80); // 20% of 400
  assert.equal(report.taxLossHarvesting.candidateCount, 1);
  assert.equal(report.taxLossHarvesting.candidates[0].symbol, 'LOSS_ST');
});

test('dataRepo exports all repository helpers cleanly in one module', () => {
  for (const fnName of [
    'listAnnouncementsDb',
    'upsertTriggerOrderDb',
    'listActiveTriggersDb',
    'listDueActiveSipsDb',
    'upsertInvestorProfileDb',
    'getInvestorProfileDb'
  ]) {
    assert.equal(typeof dataRepo[fnName], 'function', `Expected dataRepo.${fnName} to be a function`);
  }
});
