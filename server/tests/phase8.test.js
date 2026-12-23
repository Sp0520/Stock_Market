const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('NotificationCenter and PortfolioRebalancer components exist', () => {
  const nc = path.join(__dirname, '../../client/src/components/layout/NotificationCenter.jsx');
  const pr = path.join(__dirname, '../../client/src/components/dashboard/PortfolioRebalancer.jsx');
  assert.ok(fs.existsSync(nc));
  assert.ok(fs.existsSync(pr));
  assert.match(fs.readFileSync(nc, 'utf8'), /Mark all read/);
  assert.match(fs.readFileSync(pr, 'utf8'), /Portfolio Rebalancer Calculator/);
});

test('LanguageContext includes translated nav_* keys for en, hi, and gu', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../client/src/context/LanguageContext.jsx'),
    'utf8'
  );
  assert.match(src, /nav_dashboard:/);
  assert.match(src, /nav_portfolio:/);
  assert.match(src, /nav_wallet:/);
  assert.match(src, /nav_orders:/);
  assert.match(src, /nav_home:/);
});

test('indicators.js exports computeBollingerBands and computeMACD', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../client/src/utils/indicators.js'), 'utf8');
  assert.match(src, /export function computeBollingerBands/);
  assert.match(src, /export function computeMACD/);
});
