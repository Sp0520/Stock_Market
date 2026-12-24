process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase10_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { marketEvents } = require('../services/marketEngine');
const { createTriggerOrder, evaluateTriggersAgainstPrices, resetTriggerStoreForTests } = require('../services/orderTriggers');
const { revokeToken, isTokenRevoked, clearRevokedTokensForTests } = require('../utils/tokenRevocation');
const { mapWithConcurrency, createCircuitBreaker } = require('../utils/concurrency');

function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function rawRequest({ port, path: reqPath, method = 'GET', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, path: reqPath, method, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw: Buffer.concat(chunks) }));
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test('GET /api/health includes Content-Security-Policy header', async () => {
  const { server, port } = await startServer();
  try {
    const res = await rawRequest({ port, path: '/api/health' });
    assert.equal(res.status, 200);
    assert.ok(res.headers['content-security-policy'], 'CSP header should be set');
    assert.match(res.headers['content-security-policy'], /default-src 'self'/);
    assert.match(res.headers['content-security-policy'], /object-src 'none'/);
  } finally {
    server.close();
  }
});

test('gzipCompression compresses large JSON responses when Accept-Encoding: gzip', async () => {
  const { server, port } = await startServer();
  try {
    const res = await rawRequest({
      port,
      path: '/api/stocks/directory?limit=40&enrich=0',
      headers: { 'Accept-Encoding': 'gzip' }
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-encoding'], 'gzip');
    const inflated = zlib.gunzipSync(res.raw).toString('utf8');
    const json = JSON.parse(inflated);
    assert.equal(json.success, true);
    assert.ok(Array.isArray(json.data));
  } finally {
    server.close();
  }
});

test('tokenRevocation revokes JWT tokens and /api/auth/logout blocks subsequent reuse', async () => {
  clearRevokedTokensForTests();
  const { server, port } = await startServer();
  try {
    const token = jwt.sign(
      { id: 707, email: 'logout.test@investor.in', name: 'Logout User', role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    assert.equal(isTokenRevoked(token), false);

    const before = await rawRequest({
      port,
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(before.status, 200);

    const logoutRes = await rawRequest({
      port,
      path: '/api/auth/logout',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(isTokenRevoked(token), true);

    const after = await rawRequest({
      port,
      path: '/api/auth/me',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(after.status, 401);

    const bogus = await rawRequest({
      port,
      path: '/api/auth/me',
      headers: { Authorization: 'Bearer not-a-valid-jwt' }
    });
    assert.equal(bogus.status, 401);
    assert.equal(JSON.parse(bogus.raw.toString('utf8')).code, 'TOKEN_INVALID');
  } finally {
    clearRevokedTokensForTests();
    revokeToken(''); // noop guard
    server.close();
  }
});

test('POST /api/auth/forgot-password and /reset-password complete end-to-end', async () => {
  const { server, port } = await startServer();
  try {
    const email = `reset.${Date.now()}@example.com`;
    const mobile = '9876543211';
    const pan = 'FGHIJ5678K';

    // Signup OTP
    const signupOtpRes = await rawRequest({
      port,
      path: '/api/auth/send-otp',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        purpose: 'SIGNUP',
        firstname: 'Asha',
        lastname: 'Patel',
        address: 'Ahmedabad',
        email,
        mobile_number: mobile,
        pan_number: pan,
        password: 'OldPassword1',
        confirm_password: 'OldPassword1'
      })
    });
    const signupOtpJson = JSON.parse(signupOtpRes.raw.toString('utf8'));
    assert.equal(signupOtpRes.status, 200);
    assert.ok(signupOtpJson.demoOtp);

    const signupRes = await rawRequest({
      port,
      path: '/api/auth/signup',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        firstname: 'Asha',
        lastname: 'Patel',
        address: 'Ahmedabad',
        email,
        mobile_number: mobile,
        pan_number: pan,
        password: 'OldPassword1',
        confirm_password: 'OldPassword1',
        otp: signupOtpJson.demoOtp
      })
    });
    assert.equal(signupRes.status, 200);

    // Forgot password OTP
    const forgotRes = await rawRequest({
      port,
      path: '/api/auth/forgot-password',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const forgotJson = JSON.parse(forgotRes.raw.toString('utf8'));
    assert.equal(forgotRes.status, 200);
    assert.ok(forgotJson.demoOtp);

    // Reset password
    const resetRes = await rawRequest({
      port,
      path: '/api/auth/reset-password',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        otp: forgotJson.demoOtp,
        newPassword: 'NewPassword2',
        confirmPassword: 'NewPassword2'
      })
    });
    assert.equal(resetRes.status, 200);

    // Verify login OTP works with new password
    const loginOtpRes = await rawRequest({
      port,
      path: '/api/auth/send-otp',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ purpose: 'LOGIN', email, password: 'NewPassword2' })
    });
    assert.equal(loginOtpRes.status, 200);
  } finally {
    server.close();
  }
});

test('POST /api/portfolio/reset resets regular user balance and rejects admin', async () => {
  const { server, port } = await startServer();
  try {
    const userToken = jwt.sign(
      { id: 808, email: 'paper@investor.in', name: 'Paper User', role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const res = await rawRequest({
      port,
      path: '/api/portfolio/reset',
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` }
    });
    const json = JSON.parse(res.raw.toString('utf8'));
    assert.equal(res.status, 200);
    assert.equal(json.availableBalance, 125000);

    const adminToken = jwt.sign(
      { id: 9001, email: 'admin@finnexa.in', name: 'Admin', role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const adminRes = await rawRequest({
      port,
      path: '/api/portfolio/reset',
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(adminRes.status, 400);
  } finally {
    server.close();
  }
});

test('mapWithConcurrency bounds concurrency and createCircuitBreaker trips cleanly', async () => {
  let active = 0;
  let maxActive = 0;
  const results = await mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, 15));
    active -= 1;
    return n * 2;
  });
  assert.equal(maxActive, 2);
  assert.deepEqual(results.map((r) => r.value), [2, 4, 6, 8, 10, 12]);

  const breaker = createCircuitBreaker({ failureThreshold: 2, cooldownMs: 5000 });
  assert.equal(breaker.canAttempt(), true);
  breaker.recordFailure();
  assert.equal(breaker.canAttempt(), true);
  breaker.recordFailure();
  assert.equal(breaker.canAttempt(), false);
  breaker.reset();
  assert.equal(breaker.canAttempt(), true);
});

test('orderTriggers emits trigger event on marketEvents when matched', () => {
  resetTriggerStoreForTests();
  let emitted = null;
  const listener = (order) => { emitted = order; };
  marketEvents.on('trigger', listener);
  try {
    createTriggerOrder({
      userId: 501,
      symbol: 'TCS',
      side: 'SELL',
      triggerType: 'STOP_LOSS',
      triggerPrice: 3500,
      qty: 5
    });
    const hits = evaluateTriggersAgainstPrices([{ symbol: 'TCS', price: 3490 }]);
    assert.equal(hits.length, 1);
    assert.ok(emitted, 'Expected trigger event emission');
    assert.equal(emitted.symbol, 'TCS');
    assert.equal(emitted.triggeredPrice, 3490);
  } finally {
    marketEvents.off('trigger', listener);
    resetTriggerStoreForTests();
  }
});

test('GET /api/ipos/my-applications is not shadowed by /api/ipos/:id', async () => {
  const { server, port } = await startServer();
  try {
    const token = jwt.sign(
      { id: 809, email: 'ipo.check@investor.in', name: 'IPO User', role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const res = await rawRequest({
      port,
      path: '/api/ipos/my-applications',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(res.status, 200);
    const json = JSON.parse(res.raw.toString('utf8'));
    assert.equal(json.success, true);
    assert.ok(Array.isArray(json.data));
  } finally {
    server.close();
  }
});

test('GET /api/stocks/directory?sector=IT excludes generic "Listed Equity" stocks', async () => {
  const { server, port } = await startServer();
  try {
    const res = await rawRequest({
      port,
      path: '/api/stocks/directory?sector=IT&limit=24&enrich=0'
    });
    assert.equal(res.status, 200);
    const json = JSON.parse(res.raw.toString('utf8'));
    assert.equal(json.success, true);
    assert.ok(json.total > 0 && json.total < 100, `Expected IT stocks only, got ${json.total}`);
  } finally {
    server.close();
  }
});

test('Mutual Fund and SIP redeem endpoints credit wallet and prevent double-redeem', async () => {
  const { server, port } = await startServer();
  try {
    const token = jwt.sign(
      { id: 91234, email: 'redeem.tester@investor.in', name: 'Redeem Tester', role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Reset sandbox first (gives default 2 MF holdings & 2 SIP plans + ₹1,25,000 cash)
    const resetRes = await rawRequest({
      port,
      path: '/api/portfolio/reset',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(resetRes.status, 200);
    const startBal = JSON.parse(resetRes.raw.toString('utf8')).availableBalance;

    // Partial MF redeem of ₹5,000 from mf-1
    const mfPartial = await rawRequest({
      port,
      path: '/api/mutual-funds/redeem',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fundId: 'mf-1', amount: 5000 })
    });
    assert.equal(mfPartial.status, 200);
    const mfPartialJson = JSON.parse(mfPartial.raw.toString('utf8'));
    assert.equal(mfPartialJson.redeemedAmount, 5000);
    assert.equal(mfPartialJson.availableBalance, parseFloat((startBal + 5000).toFixed(2)));

    // Full MF redeem of mf-1
    const mfFull = await rawRequest({
      port,
      path: '/api/mutual-funds/redeem',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fundId: 'mf-1', redeemAll: true })
    });
    assert.equal(mfFull.status, 200);
    const mfFullJson = JSON.parse(mfFull.raw.toString('utf8'));
    assert.equal(mfFullJson.remainingHolding, null);

    // Redeeming missing MF holding returns 404
    const mfMissing = await rawRequest({
      port,
      path: '/api/mutual-funds/redeem',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fundId: 'mf-1', redeemAll: true })
    });
    assert.equal(mfMissing.status, 404);

    // Redeem SIP #1
    const sipRed = await rawRequest({
      port,
      path: '/api/sip/1/redeem',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(sipRed.status, 200);
    const sipRedJson = JSON.parse(sipRed.raw.toString('utf8'));
    assert.equal(sipRedJson.plan.status, 'REDEEMED');
    assert.ok(sipRedJson.redeemedAmount > 0);
    assert.ok(sipRedJson.availableBalance > mfFullJson.availableBalance);

    // Double-redeem SIP #1 returns 400
    const sipDouble = await rawRequest({
      port,
      path: '/api/sip/1/redeem',
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(sipDouble.status, 400);
  } finally {
    server.close();
  }
});

test('Phase 10 client artifacts exist and SW caches hashed assets', () => {
  const root = path.resolve(__dirname, '../..');
  assert.equal(fs.existsSync(path.join(root, 'client/src/components/dashboard/CanvasChart.jsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'client/src/services/api/auth.js')), true);
  const sw = fs.readFileSync(path.join(root, 'client/public/sw.js'), 'utf8');
  assert.match(sw, /\/assets\//);
  assert.match(sw, /finnexa-shell-v4/);
});
