process.env.NODE_ENV = 'test';
process.env.DB_DISABLED = process.env.DB_DISABLED || 'true';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const app = require('../server');
const errorHandler = require('../middleware/errorHandler');
const { redactMeta } = require('../utils/logger');
const { getObservabilitySnapshot } = require('../middleware/observability');

const startServer = () =>
  new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });

test('GET /api/health reports runtime nodeVersion and memory telemetry', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'ok');
    assert.equal(typeof json.nodeVersion, 'string');
    assert.ok(json.memory && json.memory.rssMb > 0 && json.memory.heapUsedMb > 0);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('errorHandler returns 400 INVALID_JSON with requestId for malformed JSON body', () => {
  const headers = {};
  let statusCode = 200;
  let body = null;
  const res = {
    headersSent: false,
    statusCode: 200,
    getHeader: (k) => headers[k.toLowerCase()],
    setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
    status: (c) => {
      statusCode = c;
      return { json: (b) => { body = b; } };
    }
  };

  errorHandler(
    { type: 'entity.parse.failed', message: 'Unexpected token' },
    { method: 'POST', originalUrl: '/api/orders/place', requestId: 'req-abc-123', headers: {} },
    res,
    () => {}
  );

  assert.equal(statusCode, 400);
  assert.equal(body.code, 'INVALID_JSON');
  assert.equal(body.requestId, 'req-abc-123');
  assert.equal(headers['x-request-id'], 'req-abc-123');
});

test('errorHandler returns 413 PAYLOAD_TOO_LARGE for oversized bodies', () => {
  let statusCode = 200;
  let body = null;
  const res = {
    headersSent: false,
    statusCode: 200,
    getHeader: () => undefined,
    setHeader: () => {},
    status: (c) => {
      statusCode = c;
      return { json: (b) => { body = b; } };
    }
  };

  errorHandler(
    { type: 'entity.too.large', message: 'request entity too large' },
    { method: 'POST', originalUrl: '/api/portfolio/import', headers: {} },
    res,
    () => {}
  );

  assert.equal(statusCode, 413);
  assert.equal(body.code, 'PAYLOAD_TOO_LARGE');
});

test('logger redactMeta strips secrets and PII recursively', () => {
  const clean = redactMeta({
    email: 'user@example.com',
    password: 'super-secret-password',
    nested: {
      otp: '123456',
      token: 'jwt-abc',
      pan: 'ABCDE1234F',
      safe: 'keep-me'
    }
  });
  assert.equal(clean.email, 'user@example.com');
  assert.equal(clean.password, '[REDACTED]');
  assert.equal(clean.nested.otp, '[REDACTED]');
  assert.equal(clean.nested.token, '[REDACTED]');
  assert.equal(clean.nested.pan, '[REDACTED]');
  assert.equal(clean.nested.safe, 'keep-me');
});

test('getObservabilitySnapshot exposes p95/p99, slowRequests, and activeRequests', () => {
  const snap = getObservabilitySnapshot();
  assert.equal(typeof snap.activeRequests, 'number');
  assert.equal(typeof snap.slowRequests, 'number');
  assert.equal(typeof snap.p95LatencyMs, 'number');
  assert.equal(typeof snap.p99LatencyMs, 'number');
});
