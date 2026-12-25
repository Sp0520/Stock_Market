const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');

function createJournalRouter({ db, isAdminUserId }) {
  const router = express.Router();
  const memoryJournal = new Map(); // key: String(userId) -> Map<orderId, { tag, note, updatedAt }>

  const getUserBucket = (userId) => {
    const key = String(userId);
    if (!memoryJournal.has(key)) memoryJournal.set(key, new Map());
    return memoryJournal.get(key);
  };

  router.get('/journal', authenticateToken, async (req, res) => {
    const userId = String(req.user.id);
    const bucket = getUserBucket(userId);
    const entries = {};

    if (!isAdminUserId(req.user.id)) {
      try {
        const [rows] = await db.query(
          'SELECT order_id, tag, note, updated_at FROM trade_journal WHERE user_id = ?',
          [userId]
        );
        for (const r of rows || []) {
          entries[r.order_id] = {
            tag: r.tag || '',
            note: r.note || '',
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString()
          };
        }
        return res.json({ success: true, data: entries });
      } catch {
        // Fallback to in-memory store when DB is offline/disabled
      }
    }

    for (const [orderId, val] of bucket.entries()) {
      entries[orderId] = val;
    }
    return res.json({ success: true, data: entries });
  });

  router.put('/journal/:orderId', authenticateToken, async (req, res) => {
    const userId = String(req.user.id);
    const orderId = String(req.params.orderId || '').trim().slice(0, 128);
    if (!orderId) {
      return res.status(400).json({ success: false, message: 'Order ID is required.' });
    }

    const cleanTag = String(req.body?.tag || '').trim().slice(0, 48);
    const cleanNote = String(req.body?.note || '').trim().slice(0, 500);
    const bucket = getUserBucket(userId);
    const updatedAt = new Date().toISOString();

    if (!cleanTag && !cleanNote) {
      bucket.delete(orderId);
      if (!isAdminUserId(req.user.id)) {
        try {
          await db.query('DELETE FROM trade_journal WHERE user_id = ? AND order_id = ?', [userId, orderId]);
        } catch {}
      }
      return res.json({ success: true, orderId, entry: null });
    }

    const entry = { tag: cleanTag, note: cleanNote, updatedAt };
    bucket.set(orderId, entry);

    if (!isAdminUserId(req.user.id)) {
      try {
        await db.query(
          `INSERT INTO trade_journal (user_id, order_id, tag, note)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE tag = VALUES(tag), note = VALUES(note), updated_at = CURRENT_TIMESTAMP`,
          [userId, orderId, cleanTag, cleanNote]
        );
      } catch {}
    }

    return res.json({ success: true, orderId, entry });
  });

  return router;
}

module.exports = { createJournalRouter };
