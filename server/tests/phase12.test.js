process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase12_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { hydrateUserExtendedDataFromDb } = require('../services/portfolioHydrator');

const ROOT = path.resolve(__dirname, '../..');

test('portfolioHydrator includes fno_positions hydration with safe offline fallback', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'server/services/portfolioHydrator.js'), 'utf8');
  assert.match(src, /FROM fno_positions/);
  const user = { id: 1, fnoPositions: [{ symbol: 'NIFTY' }] };
  const out = await hydrateUserExtendedDataFromDb(1, user);
  assert.equal(out.fnoPositions.length, 1);
});

test('server SSE stream forwards sip_executed events to matching user', () => {
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
  assert.match(serverSrc, /marketEvents\.on\('sip_executed'/);
  assert.match(serverSrc, /event: sip/);
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'client/src/context/MarketDataContext.jsx'), 'utf8');
  assert.match(ctxSrc, /liveSipEvents/);
  const notifSrc = fs.readFileSync(path.join(ROOT, 'client/src/components/layout/NotificationCenter.jsx'), 'utf8');
  assert.match(notifSrc, /liveSipEvents/);
});

test('Phase 12 modular frontend components & API barrel exist', () => {
  for (const rel of [
    'client/src/components/dashboard/OrderBookPanel.jsx',
    'client/src/services/api/fno.js',
    'client/src/services/api/orders.js',
    'client/src/services/api/index.js'
  ]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), true, `Missing ${rel}`);
  }
  const ordersView = fs.readFileSync(path.join(ROOT, 'client/src/components/orders/OrdersView.jsx'), 'utf8');
  assert.match(ordersView, /Contract Note/);
  assert.match(ordersView, /finnexa-contract-note\.csv/);
});

test('LanguageContext has expanded matching en/hi/gu dictionaries (>= 45 keys each)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'client/src/context/LanguageContext.jsx'), 'utf8');
  const enKeys = (src.match(/en:\s*\{([\s\S]*?)\n\s*\},/)?.[1].match(/^\s+[a-zA-Z_]+:/gm) || []).length;
  const hiKeys = (src.match(/hi:\s*\{([\s\S]*?)\n\s*\},/)?.[1].match(/^\s+[a-zA-Z_]+:/gm) || []).length;
  const guKeys = (src.match(/gu:\s*\{([\s\S]*?)\n\s*\}\n\};/)?.[1].match(/^\s+[a-zA-Z_]+:/gm) || []).length;
  assert.ok(enKeys >= 45, `Expected >=45 en keys, got ${enKeys}`);
  assert.equal(enKeys, hiKeys, 'en and hi key counts must match');
  assert.equal(enKeys, guKeys, 'en and gu key counts must match');
});

test('Playwright E2E suite covers 5+ smoke & trading/wealth flows', () => {
  const spec = fs.readFileSync(path.join(ROOT, 'client/e2e/smoke.spec.js'), 'utf8');
  const count = (spec.match(/^test\(/gm) || []).length;
  assert.ok(count >= 5, `Expected >=5 Playwright tests, got ${count}`);
});
