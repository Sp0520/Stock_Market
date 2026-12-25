const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const logger = require('../utils/logger');

let schemaReady = false;

async function ensureExtendedSchema() {
  if (schemaReady) return true;
  const migrationsDir = path.join(__dirname, '../db/migrations');
  if (!fs.existsSync(migrationsDir)) return false;

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (files.length === 0) return false;

  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const statements = sql
        .split(/;\s*\r?\n/)
        .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
        .filter(Boolean);

      for (const stmt of statements) {
        await db.query(stmt);
      }
    }
    schemaReady = true;
    logger.info(`Extended MySQL schema verified (${files.join(', ')})`);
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
