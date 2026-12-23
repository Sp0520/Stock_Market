const db = require('../config/db');
const logger = require('../utils/logger');

/**
 * DB-first repository layer for extended schema tables (001_extended_schema.sql).
 * Every method gracefully falls back when MySQL is unreachable or not migrated yet.
 */
async function listAnnouncementsDb(fallbackList = []) {
  try {
    const [rows] = await db.query(
      'SELECT id, title, category, message, severity, created_at FROM announcements ORDER BY created_at DESC LIMIT 100'
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return {
        source: 'MYSQL',
        data: rows.map((r) => ({
          id: r.id,
          title: r.title,
          category: r.category,
          message: r.message,
          severity: r.severity,
          date: new Date(r.created_at).toLocaleDateString('en-IN')
        }))
      };
    }
  } catch (err) {
    logger.debug('Announcements DB read skipped', { reason: err.message });
  }
  return { source: 'MEMORY', data: fallbackList };
}

async function insertAnnouncementDb({ title, category, message, severity }) {
  try {
    const [res] = await db.query(
      'INSERT INTO announcements (title, category, message, severity) VALUES (?, ?, ?, ?)',
      [title, category, message, severity]
    );
    return { persisted: true, id: res.insertId };
  } catch (err) {
    logger.debug('Announcement DB insert skipped', { reason: err.message });
    return { persisted: false, id: null };
  }
}

async function deleteAnnouncementDb(id) {
  try {
    await db.query('DELETE FROM announcements WHERE id = ?', [id]);
    return true;
  } catch (err) {
    logger.debug('Announcement DB delete skipped', { reason: err.message });
    return false;
  }
}

async function upsertRazorpayOrderDb({ orderId, userId, amountInr, mode }) {
  try {
    await db.query(
      'INSERT INTO razorpay_orders (order_id, user_id, amount_inr, mode, status) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE amount_inr = VALUES(amount_inr)',
      [orderId, userId, amountInr, mode, 'created']
    );
    return true;
  } catch (err) {
    logger.debug('Razorpay order DB insert skipped', { reason: err.message });
    return false;
  }
}

async function markRazorpayOrderPaidDb(orderId, paymentId) {
  try {
    await db.query(
      "UPDATE razorpay_orders SET status = 'paid', payment_id = ? WHERE order_id = ?",
      [paymentId, orderId]
    );
    return true;
  } catch (err) {
    logger.debug('Razorpay order DB update skipped', { reason: err.message });
    return false;
  }
}

async function persistIpoDb(ipo) {
  if (!ipo?.id) return false;
  try {
    const statusEnum = ['UPCOMING', 'OPEN', 'CLOSED', 'LISTED'].includes(String(ipo.status || '').toUpperCase())
      ? String(ipo.status).toUpperCase()
      : 'UPCOMING';
    await db.query(
      `INSERT INTO ipos (id, name, symbol, category, price_band_min, price_band_max, lot_size, issue_size, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         symbol = VALUES(symbol),
         price_band_min = VALUES(price_band_min),
         price_band_max = VALUES(price_band_max),
         lot_size = VALUES(lot_size),
         status = VALUES(status)`,
      [
        String(ipo.id),
        String(ipo.company || ipo.ipoName || ipo.symbol || 'IPO'),
        String(ipo.symbol || 'IPO').toUpperCase(),
        String(ipo.category || 'MAINBOARD'),
        Number(ipo.minPrice) || 0,
        Number(ipo.maxPrice) || Number(ipo.minPrice) || 0,
        parseInt(ipo.lotSize, 10) || 1,
        ipo.issueSize ? String(ipo.issueSize) : null,
        statusEnum
      ]
    );
    return true;
  } catch (err) {
    logger.debug('IPO DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function deleteIpoDb(id) {
  try {
    await db.query('DELETE FROM ipos WHERE id = ?', [String(id)]);
    return true;
  } catch (err) {
    logger.debug('IPO DB delete skipped', { reason: err.message });
    return false;
  }
}

module.exports = {
  listAnnouncementsDb,
  insertAnnouncementDb,
  deleteAnnouncementDb,
  upsertRazorpayOrderDb,
  markRazorpayOrderPaidDb,
  persistIpoDb,
  deleteIpoDb
};
