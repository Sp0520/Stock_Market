const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
const { SERVER_STOCK_DOMAINS, normalizeSymbol } = require('../routes/logos');
const app = require('../server');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('normalizeSymbol strips exchange suffixes and uppercases tickers', () => {
  assert.equal(normalizeSymbol('reliance.ns'), 'RELIANCE');
  assert.equal(normalizeSymbol('TCS.BO'), 'TCS');
  assert.ok(Object.keys(SERVER_STOCK_DOMAINS).length >= 300);
});

test('GET /api/logo/domains returns allowlisted stock domain registry', async () => {
  const res = await fetch(`${baseUrl}/api/logo/domains`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.count >= 300);
  assert.equal(json.domains.RELIANCE, 'ril.com');
});

test('GET /api/logo/:symbol returns 404 for unknown symbols (SSRF-safe allowlist)', async () => {
  const unknown = await fetch(`${baseUrl}/api/logo/NOTAREALTICKERXYZ`);
  assert.equal(unknown.status, 404);

  const traversal = await fetch(`${baseUrl}/api/logo/..%2Fetc%2Fpasswd`);
  assert.equal(traversal.status, 404);
});
