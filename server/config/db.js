const mysql = require('mysql2');
require('./env'); // Single source of truth for .env loading

const isTestEnv = String(process.env.NODE_ENV || '').toLowerCase() === 'test';
const enableTestDb = String(process.env.ENABLE_TEST_DB || '').toLowerCase() === 'true';
const dbDisabled =
  String(process.env.DB_DISABLED || '').toLowerCase() === 'true' ||
  (isTestEnv && !enableTestDb);

let promisePool;

if (dbDisabled) {
  const offlineError = () => {
    const err = new Error('DB_DISABLED: MySQL connection disabled in current environment');
    err.code = 'DB_DISABLED';
    return Promise.reject(err);
  };
  promisePool = {
    query: offlineError,
    execute: offlineError,
    getConnection: offlineError,
    end: async () => {},
    closePool: async () => {},
    isDisabled: true
  };
} else {
  const dbHost = process.env.DB_HOST || '127.0.0.1';
  const dbUser = process.env.DB_USER || 'root';
  const dbPass = process.env.DB_PASS !== undefined ? process.env.DB_PASS : '';
  const dbName = process.env.DB_NAME || 'stock_market_application';
  const dbPort = parseInt(process.env.DB_PORT || '3306', 10);

  console.log(`📡 Connecting to MySQL database at ${dbHost}:${dbPort}/${dbName} with user ${dbUser}...`);

  const poolOptions = {
    host: dbHost,
    user: dbUser,
    password: dbPass,
    database: dbName,
    port: dbPort,
    waitForConnections: true,
    connectionLimit: 15,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0
  };

  if (String(process.env.DB_SSL || '').toLowerCase() === 'true') {
    poolOptions.ssl = {
      rejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false'
    };
  }

  const pool = mysql.createPool(poolOptions);

  // Convert pool to promise-based functions
  promisePool = pool.promise();
  promisePool.isDisabled = false;

  promisePool.closePool = async () => {
    try {
      await promisePool.end();
    } catch {
      // ignore close errors during shutdown
    }
  };

  // Verify connection
  promisePool.getConnection()
    .then(conn => {
      console.log('✅ MySQL Database Connected successfully via Pool.');
      conn.release();
    })
    .catch(err => {
      console.error('❌ MySQL Database Connection Failed:', err.message);
    });
}

module.exports = promisePool;
