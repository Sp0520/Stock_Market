const crypto = require('crypto');
const db = require('../config/db');
const logger = require('./logger');

// Fast in-memory map: sha256(token) -> expiry timestamp (ms)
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
  const key = hashToken(token);
  REVOKED_TOKENS.set(key, expMs);

  // Best-effort write-through to MySQL for multi-instance / restart persistence
  db.query(
    'INSERT IGNORE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)',
    [key, new Date(expMs)]
  ).catch((err) => {
    logger.debug('Revoked token DB write skipped', { reason: err.message });
  });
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

async function isTokenRevokedPersistent(token) {
  if (isTokenRevoked(token)) return true;
  if (!token) return false;
  const key = hashToken(token);
  try {
    const [rows] = await db.query(
      'SELECT expires_at FROM revoked_tokens WHERE token_hash = ? LIMIT 1',
      [key]
    );
    if (Array.isArray(rows) && rows[0]) {
      const expMs = new Date(rows[0].expires_at).getTime();
      if (expMs > Date.now()) {
        REVOKED_TOKENS.set(key, expMs);
        return true;
      }
    }
  } catch (err) {
    logger.debug('Revoked token DB lookup skipped', { reason: err.message });
  }
  return false;
}

function clearRevokedTokensForTests() {
  REVOKED_TOKENS.clear();
}

module.exports = {
  revokeToken,
  isTokenRevoked,
  isTokenRevokedPersistent,
  clearRevokedTokensForTests
};
