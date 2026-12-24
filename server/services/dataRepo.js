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

async function upsertSipPlanDb(userId, plan) {
  if (!plan?.sipCode) return false;
  try {
    await db.query(
      `INSERT INTO sip_plans
         (sip_code, user_id, fund_id, fund_name, frequency, installment_amount, sip_day, duration_months, expected_return, status, installments_paid, total_invested, units_allocated, next_installment_date, start_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         installment_amount = VALUES(installment_amount),
         sip_day = VALUES(sip_day),
         installments_paid = VALUES(installments_paid),
         total_invested = VALUES(total_invested),
         units_allocated = VALUES(units_allocated)`,
      [
        plan.sipCode, userId, plan.fundId, plan.fundName,
        plan.frequency || 'MONTHLY', Number(plan.installmentAmount) || 0,
        parseInt(plan.sipDay, 10) || 10, parseInt(plan.durationMonths, 10) || 36,
        Number(plan.expectedReturn) || 12, plan.status || 'ACTIVE',
        parseInt(plan.installmentsPaid, 10) || 0, Number(plan.totalInvested) || 0,
        Number(plan.unitsAllocated) || 0, plan.nextInstallmentDate || null,
        plan.startDate || null
      ]
    );
    return true;
  } catch (err) {
    logger.debug('SIP plan DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function listSipPlansDb(userId, fallbackList = []) {
  try {
    const [rows] = await db.query(
      'SELECT * FROM sip_plans WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    );
    if (Array.isArray(rows) && rows.length > 0) {
      return { source: 'MYSQL', data: rows };
    }
  } catch (err) {
    logger.debug('SIP plans DB read skipped', { reason: err.message });
  }
  return { source: 'MEMORY', data: fallbackList };
}

async function persistIpoApplicationDb(userId, app) {
  if (!app?.applicationNo) return false;
  try {
    await db.query(
      `INSERT INTO ipo_applications (application_no, user_id, ipo_id, lots, bid_price, amount_blocked, upi_id, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE status = VALUES(status)`,
      [
        app.applicationNo, userId, app.ipoId, parseInt(app.lots, 10) || 1,
        Number(app.bidPrice) || 0, Number(app.amountBlocked || app.amount) || 0,
        app.upiId || null, app.status || 'APPLIED'
      ]
    );
    return true;
  } catch (err) {
    logger.debug('IPO application DB insert skipped', { reason: err.message });
    return false;
  }
}

async function persistBankAccountDb(userId, account) {
  if (!account?.maskedAccount) return false;
  try {
    await db.query(
      'INSERT INTO bank_accounts (user_id, bank_name, account_holder, masked_account, ifsc, is_primary) VALUES (?, ?, ?, ?, ?, ?)',
      [
        userId, account.bankName, account.accountHolder || 'Account Holder',
        account.maskedAccount, account.ifsc || '', account.isPrimary ? 1 : 0
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Bank account DB insert skipped', { reason: err.message });
    return false;
  }
}

async function persistMutualFundHoldingDb(userId, holding) {
  if (!holding?.fundId) return false;
  try {
    await db.query(
      `INSERT INTO mutual_fund_holdings (user_id, fund_id, fund_name, category, folio_number, units, invested_amount, average_nav, purchase_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         units = VALUES(units),
         invested_amount = VALUES(invested_amount),
         average_nav = VALUES(average_nav)`,
      [
        userId, holding.fundId, holding.fundName, holding.category || null,
        holding.folioNumber || `FOLIO-${holding.fundId}`,
        Number(holding.units) || 0, Number(holding.investedAmount) || 0,
        Number(holding.averageNav) || 0, holding.purchaseDate || null
      ]
    );
    return true;
  } catch (err) {
    logger.debug('MF holding DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function persistFnoPositionDb(userId, pos) {
  if (!pos?.symbol) return false;
  try {
    await db.query(
      `INSERT INTO fno_positions (user_id, symbol, instrument_type, strike_price, expiry_date, side, lots, lot_size, avg_price, margin_blocked, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId, pos.symbol, pos.instrumentType || 'CE',
        pos.strike ? Number(pos.strike) : null, pos.expiry || '2026-12-31',
        pos.side || 'BUY', parseInt(pos.lots, 10) || 1, parseInt(pos.lotSize, 10) || 25,
        Number(pos.avgPrice) || 0, Number(pos.marginBlocked) || 0, pos.status || 'OPEN'
      ]
    );
    return true;
  } catch (err) {
    logger.debug('F&O position DB insert skipped', { reason: err.message });
    return false;
  }
}

async function deleteMutualFundHoldingDb(userId, fundId) {
  if (!userId || !fundId) return false;
  try {
    await db.query('DELETE FROM mutual_fund_holdings WHERE user_id = ? AND fund_id = ?', [userId, String(fundId)]);
    return true;
  } catch (err) {
    logger.debug('MF holding DB delete skipped', { reason: err.message });
    return false;
  }
}

async function upsertInvestorProfileDb(userId, profile = {}) {
  if (!userId || !profile) return false;
  try {
    await db.query(
      `INSERT INTO user_investor_profiles (
         user_id, dob, gender, marital_status, city, pincode,
         occupation, annual_income, trading_experience, investor_type,
         risk_appetite, investment_goal, nominee_name, nominee_relation,
         is_pep, indian_tax_resident, kra_consent, onboarding_completed
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         dob = VALUES(dob),
         gender = VALUES(gender),
         marital_status = VALUES(marital_status),
         city = VALUES(city),
         pincode = VALUES(pincode),
         occupation = VALUES(occupation),
         annual_income = VALUES(annual_income),
         trading_experience = VALUES(trading_experience),
         investor_type = VALUES(investor_type),
         risk_appetite = VALUES(risk_appetite),
         investment_goal = VALUES(investment_goal),
         nominee_name = VALUES(nominee_name),
         nominee_relation = VALUES(nominee_relation),
         is_pep = VALUES(is_pep),
         indian_tax_resident = VALUES(indian_tax_resident),
         kra_consent = VALUES(kra_consent),
         onboarding_completed = VALUES(onboarding_completed)`,
      [
        userId,
        profile.dob || null,
        profile.gender || null,
        profile.maritalStatus || null,
        profile.city || null,
        profile.pincode || null,
        profile.occupation || null,
        profile.annualIncome || null,
        profile.tradingExperience || null,
        profile.investorType || null,
        profile.riskAppetite || null,
        profile.investmentGoal || null,
        profile.nomineeName || null,
        profile.nomineeRelation || null,
        profile.isPep ? 1 : 0,
        profile.indianTaxResident === false ? 0 : 1,
        profile.kraConsent ? 1 : 0,
        profile.onboardingCompleted ? 1 : 0
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Investor profile DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function getInvestorProfileDb(userId) {
  if (!userId) return null;
  try {
    const [rows] = await db.query(
      'SELECT * FROM user_investor_profiles WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const r = rows[0];
    return {
      dob: r.dob ? new Date(r.dob).toISOString().split('T')[0] : '',
      gender: r.gender || '',
      maritalStatus: r.marital_status || '',
      city: r.city || '',
      pincode: r.pincode || '',
      occupation: r.occupation || '',
      annualIncome: r.annual_income || '',
      tradingExperience: r.trading_experience || '',
      investorType: r.investor_type || '',
      riskAppetite: r.risk_appetite || '',
      investmentGoal: r.investment_goal || '',
      nomineeName: r.nominee_name || '',
      nomineeRelation: r.nominee_relation || '',
      isPep: Boolean(r.is_pep),
      indianTaxResident: r.indian_tax_resident !== 0,
      kraConsent: Boolean(r.kra_consent),
      onboardingCompleted: Boolean(r.onboarding_completed)
    };
  } catch (err) {
    logger.debug('Investor profile DB read skipped', { reason: err.message });
    return null;
  }
}

async function upsertTriggerOrderDb(order) {
  if (!order?.id) return false;
  try {
    await db.query(
      `INSERT INTO order_triggers (
         id, user_id, symbol, side, trigger_type, \`condition\`,
         trigger_price, limit_price, trail_percent, watermark_price, qty,
         status, triggered_at, triggered_price, cancelled_at,
         execution_status, execution_order_id, execution_message, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         trigger_price = VALUES(trigger_price),
         watermark_price = VALUES(watermark_price),
         status = VALUES(status),
         triggered_at = VALUES(triggered_at),
         triggered_price = VALUES(triggered_price),
         cancelled_at = VALUES(cancelled_at),
         execution_status = VALUES(execution_status),
         execution_order_id = VALUES(execution_order_id),
         execution_message = VALUES(execution_message)`,
      [
        order.id,
        order.userId,
        order.symbol,
        order.side,
        order.triggerType,
        order.condition,
        Number(order.triggerPrice) || 0,
        order.limitPrice !== null && order.limitPrice !== undefined ? Number(order.limitPrice) : null,
        order.trailPercent !== null && order.trailPercent !== undefined ? Number(order.trailPercent) : null,
        order.watermarkPrice !== null && order.watermarkPrice !== undefined ? Number(order.watermarkPrice) : null,
        parseInt(order.qty, 10) || 1,
        order.status || 'ACTIVE',
        order.triggeredAt ? new Date(order.triggeredAt) : null,
        order.triggeredPrice !== null && order.triggeredPrice !== undefined ? Number(order.triggeredPrice) : null,
        order.cancelledAt ? new Date(order.cancelledAt) : null,
        order.executionStatus || null,
        order.executionOrderId || null,
        order.executionMessage ? String(order.executionMessage).slice(0, 255) : null,
        order.createdAt ? new Date(order.createdAt) : new Date()
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Trigger order DB upsert skipped', { reason: err.message });
    return false;
  }
}

async function listActiveTriggersDb() {
  try {
    const [rows] = await db.query(
      "SELECT * FROM order_triggers WHERE status = 'ACTIVE' ORDER BY created_at DESC LIMIT 500"
    );
    if (!Array.isArray(rows)) return [];
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      symbol: r.symbol,
      side: r.side,
      triggerType: r.trigger_type,
      condition: r.condition,
      triggerPrice: Number(r.trigger_price),
      limitPrice: r.limit_price !== null ? Number(r.limit_price) : null,
      trailPercent: r.trail_percent !== null ? Number(r.trail_percent) : null,
      watermarkPrice: r.watermark_price !== null ? Number(r.watermark_price) : null,
      qty: parseInt(r.qty, 10) || 1,
      status: r.status,
      autoExecute: true,
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      triggeredAt: r.triggered_at ? new Date(r.triggered_at).toISOString() : null,
      triggeredPrice: r.triggered_price !== null ? Number(r.triggered_price) : null,
      executionStatus: r.execution_status || null,
      executionOrderId: r.execution_order_id || null,
      executionMessage: r.execution_message || null
    }));
  } catch (err) {
    logger.debug('Active triggers DB read skipped', { reason: err.message });
    return [];
  }
}

async function listDueActiveSipsDb(today = new Date().toISOString().split('T')[0]) {
  try {
    const [rows] = await db.query(
      "SELECT * FROM sip_plans WHERE status = 'ACTIVE' AND next_installment_date IS NOT NULL AND next_installment_date <= ? ORDER BY next_installment_date ASC LIMIT 200",
      [today]
    );
    return Array.isArray(rows) ? rows : [];
  } catch (err) {
    logger.debug('Due SIP plans DB read skipped', { reason: err.message });
    return [];
  }
}

module.exports = {
  listAnnouncementsDb,
  insertAnnouncementDb,
  deleteAnnouncementDb,
  upsertRazorpayOrderDb,
  markRazorpayOrderPaidDb,
  persistIpoDb,
  deleteIpoDb,
  upsertSipPlanDb,
  listSipPlansDb,
  listDueActiveSipsDb,
  persistIpoApplicationDb,
  persistBankAccountDb,
  persistMutualFundHoldingDb,
  deleteMutualFundHoldingDb,
  persistFnoPositionDb,
  upsertInvestorProfileDb,
  getInvestorProfileDb,
  upsertTriggerOrderDb,
  listActiveTriggersDb
};
