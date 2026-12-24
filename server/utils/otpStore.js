const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const logger = require('./logger');

const OTP_STORE = new Map();
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_COOLDOWN_MS = 20 * 1000;
const MAX_ATTEMPTS = 5;

function makeChallengeKey(purpose, identifier) {
  return `${String(purpose || 'LOGIN').toUpperCase()}:${String(identifier || '').trim().toLowerCase()}`;
}

/**
 * Generates a 6-digit OTP challenge stored in memory with best-effort MySQL write-through.
 */
function createChallenge(purpose, identifier, { ttlMs = DEFAULT_TTL_MS, cooldownMs = DEFAULT_COOLDOWN_MS } = {}) {
  const key = makeChallengeKey(purpose, identifier);
  const now = Date.now();
  const existing = OTP_STORE.get(key);
  if (existing && now - existing.lastSentAt < cooldownMs) {
    const waitSec = Math.ceil((cooldownMs - (now - existing.lastSentAt)) / 1000);
    return { cooldown: true, waitSec };
  }
  const otp = String(crypto.randomInt(100000, 1000000));
  const record = {
    otpHash: bcrypt.hashSync(otp, 8),
    expiresAt: now + ttlMs,
    attempts: 0,
    lastSentAt: now
  };
  OTP_STORE.set(key, record);

  db.query(
    `INSERT INTO otp_challenges (challenge_key, otp_hash, expires_at, attempts, last_sent_at)
     VALUES (?, ?, ?, 0, ?)
     ON DUPLICATE KEY UPDATE otp_hash = VALUES(otp_hash), expires_at = VALUES(expires_at), attempts = 0, last_sent_at = VALUES(last_sent_at)`,
    [key, record.otpHash, record.expiresAt, record.lastSentAt]
  ).catch((err) => {
    logger.debug('OTP DB persist skipped', { reason: err.message });
  });

  return { cooldown: false, otp, key };
}

/**
 * Verifies an OTP challenge synchronously from memory (and optionally hydrates from DB).
 */
function verifyChallenge(purpose, identifier, rawOtp) {
  const otp = String(rawOtp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    return { ok: false, message: 'Please enter a valid 6-digit OTP.' };
  }
  const key = makeChallengeKey(purpose, identifier);
  const record = OTP_STORE.get(key);
  if (!record) {
    return { ok: false, message: 'OTP not requested or expired. Please request a new OTP.' };
  }
  if (Date.now() > record.expiresAt) {
    OTP_STORE.delete(key);
    return { ok: false, message: 'OTP has expired. Please request a new OTP.' };
  }
  record.attempts += 1;
  if (record.attempts > MAX_ATTEMPTS) {
    OTP_STORE.delete(key);
    return { ok: false, message: 'Too many invalid OTP attempts. Please request a new OTP.' };
  }
  if (!bcrypt.compareSync(otp, record.otpHash)) {
    return { ok: false, message: 'Incorrect OTP. Please check and try again.' };
  }
  OTP_STORE.delete(key);
  db.query('DELETE FROM otp_challenges WHERE challenge_key = ?', [key]).catch(() => {});
  return { ok: true };
}

function clearOtpStoreForTests() {
  OTP_STORE.clear();
}

module.exports = {
  makeChallengeKey,
  createChallenge,
  verifyChallenge,
  clearOtpStoreForTests
};
