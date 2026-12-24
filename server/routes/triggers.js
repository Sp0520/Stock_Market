const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const {
  createTriggerOrder,
  listTriggerOrders,
  cancelTriggerOrder
} = require('../services/orderTriggers');
const { logAuditEvent, getClientIp } = require('../services/auditService');

const router = express.Router();

router.get('/', authenticateToken, (req, res) => {
  const orders = listTriggerOrders(req.user.id);
  res.json({ success: true, data: orders });
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const order = createTriggerOrder({
      userId: req.user.id,
      symbol: req.body.symbol,
      side: req.body.side,
      triggerType: req.body.triggerType,
      triggerPrice: req.body.triggerPrice,
      limitPrice: req.body.limitPrice,
      trailPercent: req.body.trailPercent,
      autoExecute: req.body.autoExecute !== false,
      qty: req.body.qty
    });
    await logAuditEvent({
      userId: req.user.id,
      action: 'TRIGGER_CREATED',
      entityType: 'TRIGGER_ORDER',
      entityId: order.id,
      ipAddress: getClientIp(req),
      metadata: {
        symbol: order.symbol,
        side: order.side,
        triggerType: order.triggerType,
        triggerPrice: order.triggerPrice,
        trailPercent: order.trailPercent,
        qty: order.qty
      }
    });
    const suffix = order.trailPercent ? ` (trail ${order.trailPercent}%)` : '';
    res.status(201).json({
      success: true,
      message: `${order.triggerType} ${order.side} trigger placed for ${order.qty} ${order.symbol} @ ₹${order.triggerPrice}${suffix}.`,
      data: order
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const cancelled = cancelTriggerOrder(req.user.id, req.params.id);
    if (!cancelled) {
      return res.status(404).json({ success: false, message: 'Trigger order not found.' });
    }
    await logAuditEvent({
      userId: req.user.id,
      action: 'TRIGGER_CANCELLED',
      entityType: 'TRIGGER_ORDER',
      entityId: cancelled.id,
      ipAddress: getClientIp(req)
    });
    res.json({ success: true, message: 'Trigger order cancelled.', data: cancelled });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

module.exports = router;
