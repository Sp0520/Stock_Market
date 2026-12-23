const db = require('../config/db');
const logger = require('../utils/logger');

const MAX_MEMORY_LOGS = 500;
const MEMORY_AUDIT_LOGS = [];

/**
 * Records a security/financial audit event to MySQL (when available) and a bounded ring buffer.
 */
async function logAuditEvent({
  userId = null,
  action,
  entityType = null,
  entityId = null,
  ipAddress = null,
  metadata = null
}) {
  if (!action) return null;

  const entry = {
    id: `AUD_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    user_id: userId,
    action: String(action).toUpperCase(),
    entity_type: entityType,
    entity_id: entityId !== null && entityId !== undefined ? String(entityId) : null,
    ip_address: ipAddress,
    metadata: metadata || {},
    created_at: new Date().toISOString()
  };

  MEMORY_AUDIT_LOGS.unshift(entry);
  if (MEMORY_AUDIT_LOGS.length > MAX_MEMORY_LOGS) {
    MEMORY_AUDIT_LOGS.length = MAX_MEMORY_LOGS;
  }

  try {
    await db.query(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, metadata) VALUES (?, ?, ?, ?, ?, ?)',
      [userId, entry.action, entityType, entry.entity_id, ipAddress, JSON.stringify(entry.metadata)]
    );
  } catch (err) {
    // Table may not be migrated yet or DB offline — ring buffer already captured the event
    logger.debug('Audit log DB write skipped', { action: entry.action, reason: err.message });
  }

  return entry;
}

async function getAuditLogs({ limit = 100, action = null } = {}) {
  const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
  try {
    const query = action
      ? 'SELECT id, user_id, action, entity_type, entity_id, ip_address, metadata, created_at FROM audit_logs WHERE action = ? ORDER BY created_at DESC LIMIT ?'
      : 'SELECT id, user_id, action, entity_type, entity_id, ip_address, metadata, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?';
    const params = action ? [String(action).toUpperCase(), safeLimit] : [safeLimit];
    const [rows] = await db.query(query, params);
    if (Array.isArray(rows) && rows.length > 0) {
      return { source: 'MYSQL', logs: rows };
    }
  } catch {
    // Fallback to in-memory ring buffer
  }

  const filtered = action
    ? MEMORY_AUDIT_LOGS.filter((l) => l.action === String(action).toUpperCase())
    : MEMORY_AUDIT_LOGS;
  return { source: 'MEMORY', logs: filtered.slice(0, safeLimit) };
}

function getClientIp(req) {
  const forwarded = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req?.ip || req?.socket?.remoteAddress || null;
}

module.exports = {
  logAuditEvent,
  getAuditLogs,
  getClientIp
};
