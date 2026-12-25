process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { encryptObject, decryptObject, timingSafeHexEqual } = require('../utils/crypto');
const { getIndianMarketStatus } = require('../utils/marketHours');
const { parsePositiveInteger, parsePositiveAmount, createRateLimiter } = require('../middleware/security');
const {
  verifyRazorpaySignature,
  recordRazorpayOrder,
  getRazorpayOrder,
  markRazorpayOrderPaid,
  isRazorpayPaymentUsed
} = require('../services/brokerEngine');

test('AES-256-GCM encryptObject / decryptObject round-trips broker credentials', () => {
  const secret = 'test-encryption-key-32-chars-long!!';
  const creds = { clientId: 'CL123', apiKey: 'API456', accessToken: 'TOK789' };
  const envelope = encryptObject(creds, secret);

  assert.ok(envelope.iv && envelope.tag && envelope.data);
  assert.notEqual(envelope.data, JSON.stringify(creds));

  const restored = decryptObject(envelope, secret);
  assert.deepEqual(restored, creds);
});

test('decryptObject rejects tampered ciphertext', () => {
  const secret = 'test-encryption-key-32-chars-long!!';
  const envelope = encryptObject({ accessToken: 'sensitive' }, secret);
  const tampered = { ...envelope, data: envelope.data.slice(0, -2) + (envelope.data.endsWith('aa') ? 'bb' : 'aa') };
  assert.throws(() => decryptObject(tampered, secret));
});

test('timingSafeHexEqual accurately compares equal and unequal strings', () => {
  assert.equal(timingSafeHexEqual('abcdef', 'abcdef'), true);
  assert.equal(timingSafeHexEqual('abcdef', 'abcdeg'), false);
  assert.equal(timingSafeHexEqual('short', 'muchlonger'), false);
  assert.equal(timingSafeHexEqual(null, 'abcdef'), false);
});

test('getIndianMarketStatus detects weekday open vs weekend closed (IST)', () => {
  // Wednesday 2026-12-23 05:00 UTC = 10:30 IST (market OPEN)
  const openTime = new Date('2026-12-23T05:00:00Z');
  const openStatus = getIndianMarketStatus(openTime);
  assert.equal(openStatus.isOpen, true);
  assert.equal(openStatus.session, 'REGULAR');

  // Wednesday 2026-12-23 03:35 UTC = 09:05 IST (PRE_OPEN)
  const preOpen = getIndianMarketStatus(new Date('2026-12-23T03:35:00Z'));
  assert.equal(preOpen.isOpen, false);
  assert.equal(preOpen.session, 'PRE_OPEN');

  // Saturday 2026-12-26 05:00 UTC = 10:30 IST (weekend CLOSED)
  const weekend = getIndianMarketStatus(new Date('2026-12-26T05:00:00Z'));
  assert.equal(weekend.isOpen, false);
  assert.equal(weekend.session, 'CLOSED');
});

test('parsePositiveInteger rejects decimals, zero, negatives, and NaN', () => {
  assert.equal(parsePositiveInteger(5), 5);
  assert.equal(parsePositiveInteger('12'), 12);
  assert.equal(parsePositiveInteger(1.9), null);
  assert.equal(parsePositiveInteger('2.5'), null);
  assert.equal(parsePositiveInteger(0), null);
  assert.equal(parsePositiveInteger(-3), null);
  assert.equal(parsePositiveInteger('abc'), null);
});

test('parsePositiveAmount validates bounds and rounds to paise', () => {
  assert.equal(parsePositiveAmount(100.456), 100.46);
  assert.equal(parsePositiveAmount('500'), 500);
  assert.equal(parsePositiveAmount(0), null);
  assert.equal(parsePositiveAmount(-50), null);
  assert.equal(parsePositiveAmount(1000, { min: 10, max: 500 }), null);
});

test('createRateLimiter blocks requests exceeding limit within window', () => {
  const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
  const makeReq = () => ({ headers: { 'x-forwarded-for': '203.0.113.1' }, ip: '203.0.113.1' });
  const makeRes = () => {
    const out = { statusCode: 200, headers: {}, body: null };
    return {
      setHeader: (k, v) => { out.headers[k] = v; },
      status: (c) => { out.statusCode = c; return { json: (b) => { out.body = b; return out; } }; },
      out
    };
  };

  let passed = 0;
  const r1 = makeRes();
  limiter(makeReq(), r1, () => { passed += 1; });
  const r2 = makeRes();
  limiter(makeReq(), r2, () => { passed += 1; });
  const r3 = makeRes();
  limiter(makeReq(), r3, () => { passed += 1; });

  assert.equal(passed, 2);
  assert.equal(r3.out.statusCode, 429);
  assert.equal(r3.out.body.success, false);
  assert.ok(Number(r3.out.headers['X-RateLimit-Reset']) > 0);
});

test('createRateLimiter bounds memory with maxKeys eviction', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 1, maxKeys: 2 });
  const callForIp = (ip) => {
    const out = { statusCode: 200 };
    const req = { ip, headers: {} };
    const res = {
      setHeader: () => {},
      status: (c) => { out.statusCode = c; return { json: () => out }; }
    };
    limiter(req, res, () => {});
    return out.statusCode;
  };

  assert.equal(callForIp('10.0.0.1'), 200);
  assert.equal(callForIp('10.0.0.2'), 200);
  assert.equal(callForIp('10.0.0.3'), 200); // evicts 10.0.0.1
  assert.equal(callForIp('10.0.0.1'), 200); // allowed again because evicted
});

test('otpStore exports safe bounded challenge helpers', () => {
  const { createChallenge, verifyChallenge, clearOtpStoreForTests } = require('../utils/otpStore');
  clearOtpStoreForTests();
  const c = createChallenge('LOGIN', 'bounded@example.com');
  assert.equal(c.cooldown, false);
  assert.match(c.otp, /^\d{6}$/);
  assert.equal(verifyChallenge('LOGIN', 'bounded@example.com', c.otp).ok, true);
  clearOtpStoreForTests();
});

test('Razorpay signature check validates HMAC and rejects tampered signatures', () => {
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const testSecret = 'rzp_unit_test_secret_123';
  process.env.RAZORPAY_KEY_SECRET = testSecret;
  try {
    const orderId = 'order_test_001';
    const paymentId = 'pay_test_001';
    const validSig = crypto
      .createHmac('sha256', testSecret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    assert.equal(
      verifyRazorpaySignature({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: validSig }),
      true
    );
    assert.equal(
      verifyRazorpaySignature({ razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: 'deadbeef' }),
      false
    );
    assert.equal(
      verifyRazorpaySignature({ razorpay_order_id: '', razorpay_payment_id: paymentId, razorpay_signature: validSig }),
      false
    );
  } finally {
    if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevSecret;
  }
});

test('Razorpay order registry enforces paid status and payment idempotency', () => {
  const orderId = `order_sbx_unit_${Date.now()}`;
  const paymentId = `pay_unit_${Date.now()}`;
  recordRazorpayOrder({ orderId, userId: 42, amountInr: 2500, mode: 'SANDBOX_SIMULATION' });

  const stored = getRazorpayOrder(orderId);
  assert.equal(stored.amountInr, 2500);
  assert.equal(stored.userId, 42);
  assert.equal(stored.status, 'created');
  assert.equal(isRazorpayPaymentUsed(paymentId), false);

  markRazorpayOrderPaid(orderId, paymentId);
  assert.equal(getRazorpayOrder(orderId).status, 'paid');
  assert.equal(isRazorpayPaymentUsed(paymentId), true);
});
