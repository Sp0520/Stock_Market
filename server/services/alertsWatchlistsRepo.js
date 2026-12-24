const db = require('../config/db');
const logger = require('../utils/logger');

async function upsertPriceAlertDb(alert) {
  if (!alert?.id || db.isDisabled) return false;
  try {
    await db.query(
      `INSERT INTO price_alerts
       (id, user_id, symbol, condition_type, target_price, note, triggered, triggered_price, created_at, triggered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         condition_type = VALUES(condition_type),
         target_price = VALUES(target_price),
         note = VALUES(note),
         triggered = VALUES(triggered),
         triggered_price = VALUES(triggered_price),
         triggered_at = VALUES(triggered_at)`,
      [
        alert.id,
        String(alert.userId),
        alert.symbol,
        alert.condition,
        alert.targetPrice,
        alert.note || '',
        alert.triggered ? 1 : 0,
        alert.triggeredPrice ?? null,
        alert.createdAt || new Date().toISOString(),
        alert.triggeredAt || null
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Price alert DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function deletePriceAlertDb(userId, alertId) {
  if (!alertId || db.isDisabled) return false;
  try {
    await db.query('DELETE FROM price_alerts WHERE id = ? AND user_id = ?', [alertId, String(userId)]);
    return true;
  } catch (err) {
    logger.debug('Price alert DB delete skipped', { reason: err.message });
    return false;
  }
}

async function listPriceAlertsFromDb(userId = null) {
  if (db.isDisabled) return [];
  try {
    const [rows] = userId
      ? await db.query('SELECT * FROM price_alerts WHERE user_id = ? ORDER BY created_at DESC', [String(userId)])
      : await db.query('SELECT * FROM price_alerts WHERE triggered = 0 ORDER BY created_at DESC');
    return (rows || []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      symbol: r.symbol,
      condition: r.condition_type,
      targetPrice: Number(r.target_price),
      note: r.note || '',
      triggered: Boolean(r.triggered),
      triggeredPrice: r.triggered_price !== null ? Number(r.triggered_price) : null,
      createdAt: r.created_at,
      triggeredAt: r.triggered_at || null
    }));
  } catch (err) {
    logger.debug('Price alert DB read skipped', { reason: err.message });
    return [];
  }
}

async function upsertWatchlistGroupDb(userId, group) {
  if (!group?.id || db.isDisabled) return false;
  try {
    await db.query(
      `INSERT INTO user_watchlist_groups
       (id, user_id, name, symbols_json, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         symbols_json = VALUES(symbols_json),
         is_default = VALUES(is_default)`,
      [
        group.id,
        String(userId),
        group.name,
        JSON.stringify(Array.isArray(group.symbols) ? group.symbols : []),
        group.isDefault ? 1 : 0,
        group.createdAt || new Date().toISOString()
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Watchlist group DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function deleteWatchlistGroupDb(userId, groupId) {
  if (!groupId || db.isDisabled) return false;
  try {
    await db.query('DELETE FROM user_watchlist_groups WHERE user_id = ? AND id = ?', [String(userId), groupId]);
    return true;
  } catch (err) {
    logger.debug('Watchlist group DB delete skipped', { reason: err.message });
    return false;
  }
}

async function listWatchlistGroupsFromDb(userId) {
  if (db.isDisabled || !userId) return [];
  try {
    const [rows] = await db.query(
      'SELECT * FROM user_watchlist_groups WHERE user_id = ? ORDER BY is_default DESC, created_at ASC',
      [String(userId)]
    );
    return (rows || []).map((r) => {
      let symbols = [];
      try {
        symbols = JSON.parse(r.symbols_json || '[]');
      } catch {
        symbols = [];
      }
      return {
        id: r.id,
        name: r.name,
        symbols: Array.isArray(symbols) ? symbols : [],
        isDefault: Boolean(r.is_default),
        createdAt: r.created_at
      };
    });
  } catch (err) {
    logger.debug('Watchlist group DB read skipped', { reason: err.message });
    return [];
  }
}

module.exports = {
  upsertPriceAlertDb,
  deletePriceAlertDb,
  listPriceAlertsFromDb,
  upsertWatchlistGroupDb,
  deleteWatchlistGroupDb,
  listWatchlistGroupsFromDb
};
