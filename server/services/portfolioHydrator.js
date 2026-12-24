const db = require('../config/db');
const logger = require('../utils/logger');

/**
 * Safely hydrates extended portfolio collections (MF holdings, SIP plans,
 * IPO applications, F&O positions, bank accounts) from MySQL when available.
 * Each table query is isolated so older schemas gracefully keep in-memory state.
 */
async function hydrateUserExtendedDataFromDb(userId, user) {
  if (!userId || !user) return user;

  // 1. Mutual Fund holdings
  try {
    const [mfRows] = await db.query(
      'SELECT id, fund_id, fund_name, category, folio_number, units, invested_amount, average_nav, current_nav, current_value, purchase_date FROM mutual_fund_holdings WHERE user_id = ?',
      [userId]
    );
    if (Array.isArray(mfRows) && mfRows.length > 0) {
      user.mfHoldings = mfRows
        .filter((r) => (parseFloat(r.units) || 0) > 0)
        .map((r) => ({
          id: r.id,
          fundId: r.fund_id,
          fundName: r.fund_name,
          category: r.category,
          folioNumber: r.folio_number,
          units: parseFloat(r.units) || 0,
          investedAmount: parseFloat(r.invested_amount) || 0,
          averageNav: parseFloat(r.average_nav) || 0,
          currentNav: parseFloat(r.current_nav) || parseFloat(r.average_nav) || 0,
          currentValue: parseFloat(r.current_value) || 0,
          purchaseDate: r.purchase_date ? new Date(r.purchase_date).toISOString() : new Date().toISOString()
        }));
    }
  } catch (err) {
    logger.debug('MF holdings hydration skipped', { reason: err.message });
  }

  // 2. SIP plans
  try {
    const [sipRows] = await db.query(
      'SELECT id, sip_code, fund_id, fund_name, frequency, installment_amount, sip_day, duration_months, expected_return, status, installments_paid, total_invested, units_allocated, next_installment_date, start_date FROM sip_plans WHERE user_id = ?',
      [userId]
    );
    if (Array.isArray(sipRows) && sipRows.length > 0) {
      user.sipPlans = sipRows.map((r) => ({
        id: r.id,
        sipCode: r.sip_code,
        fundId: r.fund_id,
        fundName: r.fund_name,
        frequency: r.frequency || 'MONTHLY',
        installmentAmount: parseFloat(r.installment_amount) || 0,
        sipDay: parseInt(r.sip_day, 10) || 5,
        durationMonths: parseInt(r.duration_months, 10) || 36,
        expectedReturn: parseFloat(r.expected_return) || 12,
        status: r.status || 'ACTIVE',
        installmentsPaid: parseInt(r.installments_paid, 10) || 0,
        totalInvested: parseFloat(r.total_invested) || 0,
        unitsAllocated: parseFloat(r.units_allocated) || 0,
        currentValue: parseFloat(r.total_invested) || 0,
        nextInstallmentDate: r.next_installment_date ? new Date(r.next_installment_date).toISOString().split('T')[0] : '',
        startDate: r.start_date ? new Date(r.start_date).toISOString().split('T')[0] : ''
      }));
    }
  } catch (err) {
    logger.debug('SIP plans hydration skipped', { reason: err.message });
  }

  // 3. IPO applications
  try {
    const [ipoRows] = await db.query(
      'SELECT id, application_no, ipo_id, company, investor_category, lots, bid_price, total_amount, upi_id, status, allotted_shares, refund_amount, applied_at FROM ipo_applications WHERE user_id = ? ORDER BY applied_at DESC',
      [userId]
    );
    if (Array.isArray(ipoRows) && ipoRows.length > 0) {
      user.ipoApplications = ipoRows.map((r) => ({
        id: r.id,
        applicationNo: r.application_no,
        ipoId: r.ipo_id,
        company: r.company,
        investorCategory: r.investor_category || 'RETAIL',
        lots: parseInt(r.lots, 10) || 1,
        bidPrice: parseFloat(r.bid_price) || 0,
        totalAmount: parseFloat(r.total_amount) || 0,
        upiId: r.upi_id,
        status: r.status || 'APPLIED',
        allottedShares: parseInt(r.allotted_shares, 10) || 0,
        refundAmount: parseFloat(r.refund_amount) || 0,
        appliedAt: r.applied_at ? new Date(r.applied_at).toISOString() : new Date().toISOString()
      }));
    }
  } catch (err) {
    logger.debug('IPO applications hydration skipped', { reason: err.message });
  }

  // 4. Bank accounts
  try {
    const [bankRows] = await db.query(
      'SELECT id, account_holder, bank_name, masked_account, ifsc, is_primary, verified FROM bank_accounts WHERE user_id = ?',
      [userId]
    );
    if (Array.isArray(bankRows) && bankRows.length > 0) {
      user.bankAccounts = bankRows.map((r) => ({
        id: r.id,
        accountHolder: r.account_holder,
        bankName: r.bank_name,
        maskedAccount: r.masked_account,
        ifsc: r.ifsc,
        isPrimary: Boolean(r.is_primary),
        verified: Boolean(r.verified)
      }));
    }
  } catch (err) {
    logger.debug('Bank accounts hydration skipped', { reason: err.message });
  }

  // 5. F&O open positions
  try {
    const [fnoRows] = await db.query(
      "SELECT id, symbol, instrument_type, strike_price, expiry_date, side, lots, lot_size, avg_price, margin_blocked, status, created_at FROM fno_positions WHERE user_id = ? AND status = 'OPEN' ORDER BY created_at DESC",
      [userId]
    );
    if (Array.isArray(fnoRows) && fnoRows.length > 0) {
      user.fnoPositions = fnoRows.map((r) => ({
        id: r.id,
        symbol: r.symbol,
        instrumentType: r.instrument_type,
        strike: r.strike_price !== null ? parseFloat(r.strike_price) : null,
        expiry: r.expiry_date ? new Date(r.expiry_date).toISOString().split('T')[0] : '',
        side: r.side,
        lots: parseInt(r.lots, 10) || 1,
        lotSize: parseInt(r.lot_size, 10) || 1,
        avgPrice: parseFloat(r.avg_price) || 0,
        marginBlocked: parseFloat(r.margin_blocked) || 0,
        status: r.status || 'OPEN',
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
      }));
    }
  } catch (err) {
    logger.debug('F&O positions hydration skipped', { reason: err.message });
  }

  // 6. Groww-style investor KYC profile
  try {
    const [profRows] = await db.query(
      'SELECT * FROM user_investor_profiles WHERE user_id = ? LIMIT 1',
      [userId]
    );
    if (Array.isArray(profRows) && profRows.length > 0) {
      const r = profRows[0];
      user.investorProfile = {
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
    }
  } catch (err) {
    logger.debug('Investor profile hydration skipped', { reason: err.message });
  }

  return user;
}

module.exports = { hydrateUserExtendedDataFromDb };
