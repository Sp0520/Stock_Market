const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const logger = require('../utils/logger');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations({ pool = db, migrationsDir = MIGRATIONS_DIR } = {}) {
  if (!pool || pool.isDisabled) {
    return { skipped: true, reason: 'DB_DISABLED', applied: [] };
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  if (!fs.existsSync(migrationsDir)) {
    return { skipped: false, applied: [] };
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const [rows] = await pool.query('SELECT filename FROM schema_migrations');
  const appliedSet = new Set((rows || []).map((r) => r.filename));
  const newlyApplied = [];

  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8').trim();
    if (!sql) {
      await pool.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
      newlyApplied.push(file);
      continue;
    }

    const statements = sql
      .split(/;\s*\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const stmt of statements) {
      await pool.query(stmt);
    }

    await pool.query('INSERT INTO schema_migrations (filename) VALUES (?)', [file]);
    newlyApplied.push(file);
    logger.info('Applied SQL migration', { file });
  }

  return { skipped: false, applied: newlyApplied };
}

if (require.main === module) {
  runMigrations()
    .then((res) => {
      console.log('Migration result:', res);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = { runMigrations };
