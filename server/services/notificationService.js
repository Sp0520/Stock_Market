let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

const logger = require('../utils/logger');

let customTransporter = null;

function setNotificationTransporterForTests(transporter) {
  customTransporter = transporter || null;
}

function getTransporter() {
  if (customTransporter) return customTransporter;
  if (!nodemailer) return null;
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;

  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

async function sendAlertNotificationEmail({ to, subject, text, html }) {
  if (!to || !String(to).includes('@')) {
    return { sent: false, skipped: true, reason: 'NO_RECIPIENT' };
  }
  const transporter = getTransporter();
  if (!transporter) {
    logger.debug('Email notification skipped (SMTP not configured)', { to, subject });
    return { sent: false, skipped: true, reason: 'SMTP_NOT_CONFIGURED' };
  }

  try {
    const from = (process.env.SMTP_FROM || process.env.SMTP_USER || 'alerts@finnexa.in').trim();
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      text,
      html
    });
    return { sent: true, messageId: info?.messageId || null };
  } catch (err) {
    logger.warn('Failed to send alert notification email', { message: err?.message });
    return { sent: false, skipped: false, reason: err?.message || 'SEND_ERROR' };
  }
}

async function notifyPriceAlertFired(alert, userEmail = null) {
  const to = userEmail || alert?.userEmail || null;
  if (!to) return { sent: false, skipped: true, reason: 'NO_RECIPIENT' };
  const subject = `[FinNexa Alert] ${alert.symbol} hit ₹${alert.triggeredPrice}`;
  const text = `Your price alert for ${alert.symbol} (${alert.condition} ₹${alert.targetPrice}) triggered at ₹${alert.triggeredPrice}.`;
  return sendAlertNotificationEmail({ to, subject, text });
}

async function notifyTriggerOrderFired(order, userEmail = null) {
  const to = userEmail || order?.userEmail || null;
  if (!to) return { sent: false, skipped: true, reason: 'NO_RECIPIENT' };
  const subject = `[FinNexa ${order.triggerType}] ${order.side} ${order.symbol} triggered @ ₹${order.triggeredPrice}`;
  const text = `Your ${order.triggerType} ${order.side} order for ${order.qty} ${order.symbol} (trigger ₹${order.triggerPrice}) fired at ₹${order.triggeredPrice}. Status: ${order.executionStatus}.`;
  return sendAlertNotificationEmail({ to, subject, text });
}

async function notifyPaperBotKillSwitch(bot, userEmail = null) {
  const to = userEmail || bot?.userEmail || null;
  if (!to) return { sent: false, skipped: true, reason: 'NO_RECIPIENT' };
  const subject = `[FinNexa Kill Switch] Paper bot ${bot.symbol} auto-paused`;
  const text = `Your sandbox paper bot (${bot.strategy} on ${bot.symbol}) hit its daily max-loss limit of ₹${bot.maxDailyLoss} (daily P&L: ₹${bot.dailyPnl}) and was automatically paused.`;
  return sendAlertNotificationEmail({ to, subject, text });
}

module.exports = {
  sendAlertNotificationEmail,
  notifyPriceAlertFired,
  notifyTriggerOrderFired,
  notifyPaperBotKillSwitch,
  setNotificationTransporterForTests
};
