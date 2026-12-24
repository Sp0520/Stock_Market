const crypto = require('crypto');

// Short-lived, single-use opaque tickets for SSE streams so raw JWTs never appear in URLs or logs.
const TICKET_STORE = new Map(); // ticket -> { userId, expiresAt }
const DEFAULT_TTL_MS = 60 * 1000;
const MAX_TICKETS = 10_000;

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of TICKET_STORE.entries()) {
    if (entry.expiresAt <= now) {
      TICKET_STORE.delete(key);
    }
  }
}, 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

function issueSseTicket(userId, { ttlMs = DEFAULT_TTL_MS } = {}) {
  if (userId === undefined || userId === null || userId === '') {
    throw new Error('userId is required to issue an SSE ticket.');
  }
  if (TICKET_STORE.size >= MAX_TICKETS) {
    const oldestKey = TICKET_STORE.keys().next().value;
    if (oldestKey) TICKET_STORE.delete(oldestKey);
  }
  const ticket = crypto.randomBytes(24).toString('base64url');
  const expiresAt = Date.now() + ttlMs;
  TICKET_STORE.set(ticket, { userId, expiresAt });
  return { ticket, expiresInSec: Math.ceil(ttlMs / 1000), expiresAt };
}

function consumeSseTicket(ticket) {
  if (!ticket || typeof ticket !== 'string') return null;
  const key = ticket.trim();
  const entry = TICKET_STORE.get(key);
  if (!entry) return null;
  // Single-use: always delete on read
  TICKET_STORE.delete(key);
  if (entry.expiresAt <= Date.now()) return null;
  return entry.userId;
}

function clearSseTicketsForTests() {
  TICKET_STORE.clear();
}

module.exports = {
  issueSseTicket,
  consumeSseTicket,
  clearSseTicketsForTests
};
