const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('i18n LanguageContext has matching keys for en, hi, and gu', () => {
  const file = path.join(__dirname, '../../client/src/context/LanguageContext.jsx');
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /en:\s*\{/);
  assert.match(src, /hi:\s*\{/);
  assert.match(src, /gu:\s*\{/);
  assert.match(src, /quickJump/);
  assert.match(src, /liveSse/);
  assert.match(src, /chartTerminal/);
});

test('MarketView includes Screener Presets bar', () => {
  const file = path.join(__dirname, '../../client/src/components/dashboard/MarketView.jsx');
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /SCREENER_PRESETS/);
  assert.match(src, /Top Gainers/);
  assert.match(src, /IT Leaders/);
  assert.match(src, /Banking & Finance/);
});

test('GitHub Actions CI includes e2e-smoke Playwright job', () => {
  const file = path.join(__dirname, '../../.github/workflows/ci.yml');
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /e2e-smoke:/);
  assert.match(src, /npx playwright test/);
  assert.match(src, /client-dist/);
});

test('Modular client API files exist (core.js and market.js)', () => {
  const corePath = path.join(__dirname, '../../client/src/services/api/core.js');
  const marketPath = path.join(__dirname, '../../client/src/services/api/market.js');
  assert.ok(fs.existsSync(corePath));
  assert.ok(fs.existsSync(marketPath));
  const marketSrc = fs.readFileSync(marketPath, 'utf8');
  assert.match(marketSrc, /fetchLiveMarketIndices/);
  assert.match(marketSrc, /searchEquityDirectory/);
});
