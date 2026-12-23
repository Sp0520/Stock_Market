const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('stockLogos maps 180+ top Indian stocks cleanly and provides fallback helper', () => {
  const file = path.join(__dirname, '../../client/src/data/stockLogos.js');
  const src = fs.readFileSync(file, 'utf8');

  const matches = src.match(/:\s*'[a-z0-9.-]+\.[a-z]{2,}'/gi) || [];
  assert.ok(matches.length >= 300, `Expected >=300 mapped stock domains, got ${matches.length}`);

  assert.match(src, /RELIANCE:\s*'ril\.com'/);
  assert.match(src, /TCS:\s*'tcs\.com'/);
  assert.match(src, /HDFCBANK:\s*'hdfcbank\.com'/);
  assert.match(src, /ZOMATO:\s*'zomato\.com'/);
  assert.match(src, /export function getStockLogoUrl/);
  assert.match(src, /VITE_LOGO_DEV_KEY/);
  assert.match(src, /google\.com\/s2\/favicons/);
});

test('StockAvatar requests same-origin proxy for all listed symbols with automatic monogram fallback', () => {
  const file = path.join(__dirname, '../../client/src/components/common/StockAvatar.jsx');
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /getStockDomain/);
  assert.match(src, /\/logo\//);
  assert.doesNotMatch(src, /if\s*\(\s*!domain\s*\)\s*return\s+null/);
  assert.match(src, /onError=/);
  assert.match(src, /naturalWidth < 12/);
  assert.match(src, /loading="lazy"/);
});
