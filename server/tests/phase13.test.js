process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase13_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createChallenge, verifyChallenge, clearOtpStoreForTests } = require('../utils/otpStore');
const { isTokenRevokedPersistent, revokeToken, clearRevokedTokensForTests } = require('../utils/tokenRevocation');

const ROOT = path.resolve(__dirname, '../..');

test('SQL migration includes revoked_tokens and otp_challenges tables', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'server/db/migrations/001_extended_schema.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS revoked_tokens/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS otp_challenges/);
});

test('otpStore create/verify lifecycle, cooldown, wrong OTP, and reuse block', () => {
  clearOtpStoreForTests();
  const c1 = createChallenge('LOGIN', 'test@finnexa.in', { cooldownMs: 5000 });
  assert.equal(c1.cooldown, false);
  assert.match(c1.otp, /^\d{6}$/);

  const cd = createChallenge('LOGIN', 'test@finnexa.in', { cooldownMs: 5000 });
  assert.equal(cd.cooldown, true);

  const wrong = verifyChallenge('LOGIN', 'test@finnexa.in', '000000' === c1.otp ? '111111' : '000000');
  assert.equal(wrong.ok, false);

  const ok = verifyChallenge('LOGIN', 'test@finnexa.in', c1.otp);
  assert.equal(ok.ok, true);

  // Replay rejected
  const replay = verifyChallenge('LOGIN', 'test@finnexa.in', c1.otp);
  assert.equal(replay.ok, false);
  clearOtpStoreForTests();
});

test('tokenRevocation persistent helper falls back gracefully offline', async () => {
  clearRevokedTokensForTests();
  revokeToken('sample.jwt.token');
  assert.equal(await isTokenRevokedPersistent('sample.jwt.token'), true);
  assert.equal(await isTokenRevokedPersistent('other.jwt.token'), false);
  clearRevokedTokensForTests();
});

test('root package.json and server/package.json dependencies stay in sync', () => {
  const rootDeps = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).dependencies;
  const serverDeps = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/package.json'), 'utf8')).dependencies;
  assert.deepEqual(serverDeps, rootDeps);
});

test('Phase 13 modular health router, AdminHealthPanel, and i18n wiring exist', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'server/routes/health.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'client/src/components/admin/AdminHealthPanel.jsx')), true);
  for (const view of [
    'client/src/components/dashboard/HomeDashboardView.jsx',
    'client/src/components/dashboard/PortfolioView.jsx',
    'client/src/components/dashboard/TradingTerminalView.jsx'
  ]) {
    const src = fs.readFileSync(path.join(ROOT, view), 'utf8');
    assert.match(src, /useLanguage/, `${view} should use useLanguage()`);
  }
});
