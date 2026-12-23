const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const logger = require('../utils/logger');

let schemaReady = false;

async function ensureExtendedSchema() {
  if (schemaReady) return true;
  const migrationPath = path.join(__dirname, '../db/migrations/001_extended_schema.sql');
  if (!fs.existsSync(migrationPath)) return false;

  try {
    const sql = fs.readFileSync(migrationPath, 'utf8');
    const statements = sql
      .split(/;\s*\r?\n/)
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await db.query(stmt);
    }
    schemaReady = true;
    logger.info('Extended MySQL schema verified (001_extended_schema.sql)');
    return true;
  } catch (err) {
    logger.warn('Extended schema auto-migration skipped (DB unavailable or restricted)', {
      message: err.message
    });
    return false;
  }
}

module.exports = {
  ensureExtendedSchema
};
