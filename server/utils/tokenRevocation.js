const crypto = require('crypto');

// Map of sha256(token) -> expiry timestamp (ms)
const REVOKED_TOKENS = new Map();
const MAX_REVOKED_ENTRIES = 10_000;

const hashToken = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, expMs] of REVOKED_TOKENS.entries()) {
    if (expMs <= now) {
      REVOKED_TOKENS.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

function revokeToken(token, expSeconds = null) {
  if (!token) return false;
  if (REVOKED_TOKENS.size >= MAX_REVOKED_ENTRIES) {
    const oldestKey = REVOKED_TOKENS.keys().next().value;
    if (oldestKey) REVOKED_TOKENS.delete(oldestKey);
  }
  const expMs = expSeconds && Number.isFinite(Number(expSeconds))
    ? Number(expSeconds) * 1000
    : Date.now() + 7 * 24 * 60 * 60 * 1000;
  REVOKED_TOKENS.set(hashToken(token), expMs);
  return true;
}

function isTokenRevoked(token) {
  if (!token) return false;
  const key = hashToken(token);
  const expMs = REVOKED_TOKENS.get(key);
  if (!expMs) return false;
  if (expMs <= Date.now()) {
    REVOKED_TOKENS.delete(key);
    return false;
  }
  return true;
}

function clearRevokedTokensForTests() {
  REVOKED_TOKENS.clear();
}

module.exports = {
  revokeToken,
  isTokenRevoked,
  clearRevokedTokensForTests
};
