const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/authMiddleware');
const {
  listAnnouncementsDb,
  insertAnnouncementDb,
  deleteAnnouncementDb
} = require('../services/dataRepo');
const { logAuditEvent, getClientIp } = require('../services/auditService');

function createAnnouncementsRouter({ memoryStore }) {
  const router = express.Router();

  router.get('/announcements', async (req, res) => {
    const result = await listAnnouncementsDb(memoryStore);
    res.json({ success: true, source: result.source, data: result.data });
  });

  router.get('/admin/announcements', authenticateToken, requireAdmin, async (req, res) => {
    const result = await listAnnouncementsDb(memoryStore);
    res.json({ success: true, source: result.source, data: result.data });
  });

  router.post('/admin/announcements', authenticateToken, requireAdmin, async (req, res) => {
    const { title, category = 'MARKET_ALERT', message, severity = 'INFO' } = req.body || {};
    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }
    const dbRes = await insertAnnouncementDb({ title, category, message, severity });
    const newAnn = {
      id: dbRes.id || Date.now(),
      title: String(title).trim(),
      category: String(category).toUpperCase(),
      message: String(message).trim(),
      severity: String(severity).toUpperCase(),
      date: 'Just Now'
    };
    memoryStore.unshift(newAnn);

    await logAuditEvent({
      userId: req.user.id,
      action: 'ANNOUNCEMENT_CREATED',
      entityType: 'ANNOUNCEMENT',
      entityId: newAnn.id,
      ipAddress: getClientIp(req),
      metadata: { title: newAnn.title, category: newAnn.category }
    });

    res.status(201).json({
      success: true,
      persisted: dbRes.persisted,
      message: 'Announcement published.',
      data: newAnn
    });
  });

  router.delete('/admin/announcements/:id', authenticateToken, requireAdmin, async (req, res) => {
    const id = parseInt(req.params.id, 10);
    await deleteAnnouncementDb(id);
    const idx = memoryStore.findIndex((a) => a.id === id);
    if (idx >= 0) memoryStore.splice(idx, 1);

    await logAuditEvent({
      userId: req.user.id,
      action: 'ANNOUNCEMENT_DELETED',
      entityType: 'ANNOUNCEMENT',
      entityId: id,
      ipAddress: getClientIp(req)
    });

    res.json({ success: true, message: 'Announcement removed.' });
  });

  return router;
}

module.exports = createAnnouncementsRouter;
