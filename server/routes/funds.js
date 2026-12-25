const crypto = require('crypto');
const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const { parsePositiveAmount } = require('../middleware/security');
const { logAuditEvent, getClientIp } = require('../services/auditService');
const logger = require('../utils/logger');

function createFundsRouter({
  db,
  isAdminUserId,
  getUserSessionData,
  createRazorpayOrder,
  verifyRazorpaySignature,
  getRazorpayOrder,
  markRazorpayOrderPaid,
  isRazorpayPaymentUsed
}) {
  const router = express.Router();

  router.post('/funds/deposit', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const { amount, method } = req.body;
    const numAmt = parsePositiveAmount(amount, { min: 1, max: 10_000_000 });

    if (!numAmt) {
      return res.status(400).json({ success: false, message: 'Deposit amount must be between ₹1 and ₹1,00,00,000.' });
    }

    const user = getUserSessionData(userId);
    const txnId = `DEP_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    let finalBalance = parseFloat((user.availableBalance + numAmt).toFixed(2));

    if (!isAdminUserId(userId)) {
      let connection = null;
      try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        await connection.query('SELECT available_balance FROM users WHERE id=? FOR UPDATE', [userId]);
        await connection.query('UPDATE users SET available_balance = available_balance + ? WHERE id=?', [numAmt, userId]);
        await connection.query(
          "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
          [numAmt, txnId, `Deposit via ${method || 'UPI'}`, userId]
        );
        const [rows] = await connection.query('SELECT available_balance FROM users WHERE id=?', [userId]);
        if (rows && rows[0]) {
          finalBalance = parseFloat(rows[0].available_balance);
        }
        await connection.commit();
      } catch (err) {
        if (connection) {
          try { await connection.rollback(); } catch {}
        }
        logger.warn('Funds deposit DB transaction failed, executing in-memory fallback', { message: err.message });
      } finally {
        if (connection) connection.release();
      }
    }

    user.availableBalance = finalBalance;
    user.transactions.unshift({
      id: txnId,
      payment_date: new Date().toISOString(),
      payment_id: txnId,
      description: `Deposit via ${method || 'UPI'}`,
      status: 'COMPLETED',
      debit: 0,
      credit: numAmt
    });

    res.json({
      success: true,
      message: `₹${numAmt.toLocaleString('en-IN')} added to wallet successfully.`,
      availableBalance: user.availableBalance
    });
  });

  router.post('/funds/withdraw', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const { amount, bankAccountId, bankLabel } = req.body;
    const numAmt = parsePositiveAmount(amount, { min: 1, max: 10_000_000 });

    if (!numAmt) {
      return res.status(400).json({ success: false, message: 'Withdrawal amount must be between ₹1 and ₹1,00,00,000.' });
    }

    const user = getUserSessionData(userId);
    const selectedBank = (user.bankAccounts || []).find((b) => b.id === bankAccountId)
      || (user.bankAccounts || []).find((b) => b.isPrimary);
    const targetLabel = bankLabel || (selectedBank ? `${selectedBank.bankName} (${selectedBank.maskedAccount})` : 'Linked Bank Account');
    const txnId = `WIT_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    let finalBalance = null;
    let dbInsufficient = false;

    if (!isAdminUserId(userId)) {
      let connection = null;
      try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        const [userRows] = await connection.query('SELECT available_balance FROM users WHERE id=? FOR UPDATE', [userId]);
        if (userRows && userRows[0]) {
          const dbBalance = parseFloat(userRows[0].available_balance);
          if (dbBalance < numAmt) {
            dbInsufficient = true;
            await connection.rollback();
          } else {
            await connection.query('UPDATE users SET available_balance = available_balance - ? WHERE id=?', [numAmt, userId]);
            await connection.query(
              "INSERT INTO users_transaction (debit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
              [numAmt, txnId, `IMPS Withdrawal to ${targetLabel}`, userId]
            );
            const [rows] = await connection.query('SELECT available_balance FROM users WHERE id=?', [userId]);
            if (rows && rows[0]) {
              finalBalance = parseFloat(rows[0].available_balance);
            }
            await connection.commit();
          }
        } else {
          await connection.rollback();
        }
      } catch (err) {
        if (connection) {
          try { await connection.rollback(); } catch {}
        }
        logger.warn('Funds withdrawal DB transaction failed, executing in-memory fallback', { message: err.message });
      } finally {
        if (connection) connection.release();
      }
    }

    if (dbInsufficient) {
      return res.status(400).json({ success: false, message: 'Insufficient balance for withdrawal.' });
    }

    if (finalBalance === null) {
      if (user.availableBalance < numAmt) {
        return res.status(400).json({ success: false, message: 'Insufficient balance for withdrawal.' });
      }
      finalBalance = parseFloat((user.availableBalance - numAmt).toFixed(2));
    }

    user.availableBalance = finalBalance;
    user.transactions.unshift({
      id: txnId,
      payment_date: new Date().toISOString(),
      payment_id: txnId,
      description: `IMPS Withdrawal to ${targetLabel}`,
      status: 'COMPLETED',
      debit: numAmt,
      credit: 0
    });

    return res.json({
      success: true,
      message: `₹${numAmt.toLocaleString('en-IN')} withdrawal initiated to ${targetLabel}.`,
      availableBalance: user.availableBalance
    });
  });

  router.post('/razorpay/create-order', authenticateToken, async (req, res) => {
    const numAmt = parsePositiveAmount(req.body.amount, { min: 10, max: 10_000_000 });
    if (!numAmt) {
      return res.status(400).json({ success: false, message: 'Razorpay deposit must be between ₹10 and ₹1,00,00,000.' });
    }
    try {
      const data = await createRazorpayOrder({
        amountInr: numAmt,
        receipt: `finnexa_${req.user.id}_${Date.now()}`,
        userId: req.user.id
      });
      res.json({ success: true, ...data });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Unable to create Razorpay order.' });
    }
  });

  router.post('/razorpay/verify', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, method = 'Razorpay UPI' } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id) {
      return res.status(400).json({ success: false, message: 'Razorpay order ID and payment ID are required.' });
    }

    if (isRazorpayPaymentUsed(razorpay_payment_id)) {
      return res.status(409).json({ success: false, message: 'This payment has already been verified and credited.' });
    }

    const isValid = verifyRazorpaySignature({ razorpay_order_id, razorpay_payment_id, razorpay_signature });
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Razorpay signature verification failed.' });
    }

    const serverOrder = getRazorpayOrder(razorpay_order_id);
    if (!serverOrder) {
      return res.status(400).json({ success: false, message: 'Unknown or expired Razorpay order ID.' });
    }
    if (serverOrder.userId !== null && String(serverOrder.userId) !== String(userId)) {
      return res.status(403).json({ success: false, message: 'Order does not belong to the authenticated user.' });
    }
    if (serverOrder.status === 'paid') {
      return res.status(409).json({ success: false, message: 'This order has already been credited.' });
    }

    const numAmt = Number(serverOrder.amountInr) || parsePositiveAmount(amount, { min: 10, max: 10_000_000 });
    if (!numAmt || numAmt <= 0) {
      return res.status(400).json({ success: false, message: 'Valid deposit amount required.' });
    }

    markRazorpayOrderPaid(razorpay_order_id, razorpay_payment_id);
    logAuditEvent({
      userId,
      action: 'RAZORPAY_CREDIT',
      entityType: 'RAZORPAY_ORDER',
      entityId: razorpay_order_id,
      ipAddress: getClientIp(req),
      metadata: { paymentId: razorpay_payment_id, amountInr: numAmt, method }
    }).catch(() => {});

    const user = getUserSessionData(userId);
    let finalBalance = parseFloat((user.availableBalance + numAmt).toFixed(2));
    if (!isAdminUserId(userId)) {
      let connection = null;
      try {
        connection = await db.getConnection();
        await connection.beginTransaction();
        await connection.query('SELECT available_balance FROM users WHERE id=? FOR UPDATE', [userId]);
        await connection.query('UPDATE users SET available_balance = available_balance + ? WHERE id=?', [numAmt, userId]);
        await connection.query(
          "INSERT INTO users_transaction (credit, payment_id, description, user_id, status) VALUES (?, ?, ?, ?, 'COMPLETED')",
          [numAmt, razorpay_payment_id, `Deposit via ${method}`, userId]
        );
        const [rows] = await connection.query('SELECT available_balance FROM users WHERE id=?', [userId]);
        if (rows && rows[0]) {
          finalBalance = parseFloat(rows[0].available_balance);
        }
        await connection.commit();
      } catch (err) {
        if (connection) {
          try { await connection.rollback(); } catch {}
        }
        logger.warn('Razorpay verify DB update failed, using in-memory fallback', { message: err.message });
      } finally {
        if (connection) connection.release();
      }
    }

    user.availableBalance = finalBalance;
    user.transactions.unshift({
      id: razorpay_payment_id,
      payment_date: new Date().toISOString(),
      payment_id: razorpay_payment_id,
      description: `Deposit via ${method} (${razorpay_order_id})`,
      status: 'COMPLETED',
      debit: 0,
      credit: numAmt
    });

    res.json({
      success: true,
      message: `₹${numAmt.toLocaleString('en-IN')} added via ${method}.`,
      availableBalance: user.availableBalance
    });
  });

  return router;
}

module.exports = { createFundsRouter };
