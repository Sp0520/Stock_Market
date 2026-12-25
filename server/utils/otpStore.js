const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const logger = require('./logger');

const OTP_STORE = new Map();
const MAX_OTP_ENTRIES = 10_000;
const DEFAULT_TTL_MS = 5 * 60 * 1000;
const DEFAULT_COOLDOWN_MS = 20 * 1000;
const MAX_ATTEMPTS = 5;

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of OTP_STORE.entries()) {
    if (entry.expiresAt <= now) {
      OTP_STORE.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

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
  if (!existing && OTP_STORE.size >= MAX_OTP_ENTRIES) {
    const oldestKey = OTP_STORE.keys().next().value;
    if (oldestKey !== undefined) OTP_STORE.delete(oldestKey);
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
 * Verifies an OTP challenge synchronously from memory.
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
    db.query('DELETE FROM otp_challenges WHERE challenge_key = ?', [key]).catch(() => {});
    return { ok: false, message: 'OTP has expired. Please request a new OTP.' };
  }
  record.attempts += 1;
  if (record.attempts > MAX_ATTEMPTS) {
    OTP_STORE.delete(key);
    db.query('DELETE FROM otp_challenges WHERE challenge_key = ?', [key]).catch(() => {});
    return { ok: false, message: 'Too many invalid OTP attempts. Please request a new OTP.' };
  }
  if (!bcrypt.compareSync(otp, record.otpHash)) {
    db.query('UPDATE otp_challenges SET attempts = ? WHERE challenge_key = ?', [record.attempts, key]).catch(() => {});
    return { ok: false, message: 'Incorrect OTP. Please check and try again.' };
  }
  OTP_STORE.delete(key);
  db.query('DELETE FROM otp_challenges WHERE challenge_key = ?', [key]).catch(() => {});
  return { ok: true };
}

/**
 * Verifies an OTP challenge against memory first, falling back to MySQL otp_challenges
 * so OTP verification survives restarts and works across multiple server instances.
 */
async function verifyChallengePersistent(purpose, identifier, rawOtp) {
  const otp = String(rawOtp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    return { ok: false, message: 'Please enter a valid 6-digit OTP.' };
  }
  const key = makeChallengeKey(purpose, identifier);
  if (OTP_STORE.has(key)) {
    return verifyChallenge(purpose, identifier, otp);
  }
  try {
    const [rows] = await db.query(
      'SELECT otp_hash, expires_at, attempts, last_sent_at FROM otp_challenges WHERE challenge_key = ? LIMIT 1',
      [key]
    );
    if (!Array.isArray(rows) || !rows[0]) {
      return { ok: false, message: 'OTP not requested or expired. Please request a new OTP.' };
    }
    const row = rows[0];
    const record = {
      otpHash: String(row.otp_hash || ''),
      expiresAt: Number(row.expires_at) || 0,
      attempts: Number(row.attempts) || 0,
      lastSentAt: Number(row.last_sent_at) || 0
    };
    if (Date.now() > record.expiresAt) {
      db.query('DELETE FROM otp_challenges WHERE challenge_key = ?', [key]).catch(() => {});
      return { ok: false, message: 'OTP has expired. Please request a new OTP.' };
    }
    OTP_STORE.set(key, record);
    return verifyChallenge(purpose, identifier, otp);
  } catch (err) {
    logger.debug('OTP DB lookup skipped', { reason: err.message });
    return { ok: false, message: 'OTP not requested or expired. Please request a new OTP.' };
  }
}

function clearOtpStoreForTests() {
  OTP_STORE.clear();
}

module.exports = {
  makeChallengeKey,
  createChallenge,
  verifyChallenge,
  verifyChallengePersistent,
  clearOtpStoreForTests
};
