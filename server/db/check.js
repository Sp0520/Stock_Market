// Database & Migration Health Check CLI (`npm run db:check`)
// Safely verifies MySQL connectivity and checks for required tables without printing secrets.

const db = require('../config/db');

const EXPECTED_TABLES = [
  'price_alerts',
  'user_watchlist_groups',
  'paper_trading_bots'
];

async function checkDatabaseHealth(pool = db) {
  if (!pool || pool.isDisabled) {
    return {
      ok: true,
      mode: 'SANDBOX_IN_MEMORY',
      connected: false,
      tables: [],
      missingTables: EXPECTED_TABLES,
      message: 'DB is disabled (DB_DISABLED=true or test env). App runs in in-memory sandbox mode.'
    };
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const [rows] = await conn.query('SHOW TABLES');
    const tables = (rows || []).map((r) => String(Object.values(r)[0] || '').toLowerCase());
    const missingTables = EXPECTED_TABLES.filter((t) => !tables.includes(t));
    return {
      ok: missingTables.length === 0,
      mode: 'MYSQL',
      connected: true,
      tables,
      missingTables,
      message:
        missingTables.length === 0
          ? `Connected to MySQL (${tables.length} tables found; all required tables present).`
          : `Connected to MySQL, but missing tables: ${missingTables.join(', ')}. Run "npm run migrate".`
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'MYSQL_ERROR',
      connected: false,
      tables: [],
      missingTables: EXPECTED_TABLES,
      errorCode: err.code || 'UNKNOWN',
      message: `MySQL connection failed (${err.code || 'ERROR'}): ${err.message}. Check DB_HOST, DB_USER, DB_PASS, DB_NAME in .env / Render env vars.`
    };
  } finally {
    if (conn && typeof conn.release === 'function') conn.release();
  }
}

if (require.main === module) {
  checkDatabaseHealth()
    .then(async (result) => {
      console.log(`[db:check] Mode: ${result.mode}`);
      console.log(`[db:check] ${result.message}`);
      if (db && typeof db.closePool === 'function') await db.closePool();
      process.exit(result.ok ? 0 : 1);
    })
    .catch(async (err) => {
      console.error('[db:check] Unexpected error:', err.message);
      if (db && typeof db.closePool === 'function') await db.closePool();
      process.exit(1);
    });
}

module.exports = { checkDatabaseHealth, EXPECTED_TABLES };
