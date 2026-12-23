const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
const {
  SERVER_STOCK_DOMAINS,
  MASTER_NAME_MAP,
  normalizeSymbol,
  pickBestCompanyDomain
} = require('../routes/logos');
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

test('GET /api/logo/domains returns allowlisted stock domain registry and full listed coverage', async () => {
  const res = await fetch(`${baseUrl}/api/logo/domains`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.ok(json.count >= 300);
  assert.ok(json.totalListedCovered >= 5000, `Expected >=5000 unique listed keys, got ${json.totalListedCovered}`);
  assert.equal(json.domains.RELIANCE, 'ril.com');
});

test('MASTER_NAME_MAP indexes all NSE/BSE listed companies and BSE scrip codes', () => {
  assert.ok(MASTER_NAME_MAP.size >= 5000, `Expected >=5000 master entries, got ${MASTER_NAME_MAP.size}`);
  assert.ok(MASTER_NAME_MAP.has('20MICRONS'));
  assert.ok(MASTER_NAME_MAP.has('AARTIDRUGS'));
  assert.ok(MASTER_NAME_MAP.has('543151'));
});

test('pickBestCompanyDomain chooses exact corporate domains and rejects unrelated matches', () => {
  assert.equal(
    pickBestCompanyDomain('20 Microns Limited', [
      { name: 'Lama corn', domain: 'microns.io' },
      { name: '20 Microns Limited', domain: '20microns.com' }
    ]),
    '20microns.com'
  );
  assert.equal(
    pickBestCompanyDomain('Aarti Drugs Limited', [
      { name: 'Aarti Drugs Limited', domain: 'aartidrugs.com' }
    ]),
    'aartidrugs.com'
  );
  assert.equal(
    pickBestCompanyDomain('Ajmera Realty & Infra India Limited', [
      { name: 'Ajmera Fashion', domain: 'ajmerafashion.com' },
      { name: 'Ajmera', domain: 'ajmera.co.in' },
      { name: 'AJMERA OPTICS', domain: 'ajmeraoptics.com' }
    ]),
    'ajmera.co.in'
  );
  assert.equal(
    pickBestCompanyDomain('GlaxoSmithKline Pharmaceuticals Limited', [
      { name: 'GlaxoSmithKline', domain: 'farmenergy.co.uk' }
    ]),
    null
  );
  assert.equal(
    pickBestCompanyDomain('Totally Unknown Corp Limited', [
      { name: 'Random Bakery', domain: 'randombakery.de' }
    ]),
    null
  );
});

test('GET /api/logo/:symbol returns 404 for unknown symbols (SSRF-safe allowlist)', async () => {
  const unknown = await fetch(`${baseUrl}/api/logo/NOTAREALTICKERXYZ`);
  assert.equal(unknown.status, 404);

  const traversal = await fetch(`${baseUrl}/api/logo/..%2Fetc%2Fpasswd`);
  assert.equal(traversal.status, 404);
});
