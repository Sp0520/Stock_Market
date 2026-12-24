const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const {
  createPriceAlert,
  listPriceAlerts,
  deletePriceAlert,
  resetPriceAlert
} = require('../services/alertService');
const { logAuditEvent, getClientIp } = require('../services/auditService');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  const alerts = listPriceAlerts(req.user.id);
  res.json({ success: true, data: alerts });
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const alert = createPriceAlert({
      userId: req.user.id,
      symbol: req.body.symbol,
      condition: req.body.condition,
      targetPrice: req.body.targetPrice,
      note: req.body.note
    });
    await logAuditEvent({
      userId: req.user.id,
      action: 'PRICE_ALERT_CREATED',
      entityType: 'PRICE_ALERT',
      entityId: alert.id,
      ipAddress: getClientIp(req),
      metadata: {
        symbol: alert.symbol,
        condition: alert.condition,
        targetPrice: alert.targetPrice
      }
    });
    res.status(201).json({
      success: true,
      message: `Price alert set for ${alert.symbol} ${alert.condition} ₹${alert.targetPrice}.`,
      data: alert
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.post('/:id/reset', authenticateToken, (req, res) => {
  const reset = resetPriceAlert(req.user.id, req.params.id);
  if (!reset) {
    return res.status(404).json({ success: false, message: 'Price alert not found.' });
  }
  res.json({ success: true, message: 'Price alert re-armed.', data: reset });
});

router.delete('/:id', authenticateToken, async (req, res) => {
  const deleted = deletePriceAlert(req.user.id, req.params.id);
  if (!deleted) {
    return res.status(404).json({ success: false, message: 'Price alert not found.' });
  }
  await logAuditEvent({
    userId: req.user.id,
    action: 'PRICE_ALERT_DELETED',
    entityType: 'PRICE_ALERT',
    entityId: deleted.id,
    ipAddress: getClientIp(req)
  });
  res.json({ success: true, message: 'Price alert deleted.', data: deleted });
});

module.exports = router;
