const mysql = require('mysql2');
require('./env'); // Single source of truth for .env loading

const dbHost = process.env.DB_HOST || '127.0.0.1';
const dbUser = process.env.DB_USER || 'root';
const dbPass = process.env.DB_PASS !== undefined ? process.env.DB_PASS : '';
const dbName = process.env.DB_NAME || 'stock_market_application';
const dbPort = parseInt(process.env.DB_PORT || '3306', 10);

console.log(`📡 Connecting to MySQL database at ${dbHost}:${dbPort}/${dbName} with user ${dbUser}...`);

const pool = mysql.createPool({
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
});

// Convert pool to promise-based functions
const promisePool = pool.promise();

// Verify connection
promisePool.getConnection()
  .then(conn => {
    console.log('✅ MySQL Database Connected successfully via Pool.');
    conn.release();
  })
  .catch(err => {
    console.error('❌ MySQL Database Connection Failed:', err.message);
  });

module.exports = promisePool;
