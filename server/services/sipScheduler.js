const { marketEvents } = require('./marketEngine');
const { upsertSipPlanDb, listDueActiveSipsDb } = require('./dataRepo');
const { logAuditEvent } = require('./auditService');

function advanceDate(dateStr, frequency = 'MONTHLY') {
  const base = dateStr ? new Date(dateStr) : new Date();
  const next = Number.isFinite(base.getTime()) ? new Date(base) : new Date();
  if (String(frequency).toUpperCase() === 'WEEKLY') {
    next.setDate(next.getDate() + 7);
  } else if (String(frequency).toUpperCase() === 'QUARTERLY') {
    next.setMonth(next.getMonth() + 3);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return next.toISOString().split('T')[0];
}

/**
 * Executes due ACTIVE SIP installments across all in-memory user sessions.
 * Safe to invoke periodically or in unit tests with an explicit `today` string (YYYY-MM-DD).
 */
async function processDueSips({ users = [], funds = [], getNav = async (f) => f, today = new Date().toISOString().split('T')[0] } = {}) {
  const executed = [];
  const skipped = [];

  for (const user of users) {
    if (!user || !Array.isArray(user.sipPlans)) continue;
    for (const plan of user.sipPlans) {
      if (plan.status !== 'ACTIVE') continue;
      if (!plan.nextInstallmentDate || plan.nextInstallmentDate > today) continue;

      const amt = parseFloat(plan.installmentAmount) || 0;
      if (amt <= 0) continue;

      if ((parseFloat(user.availableBalance) || 0) < amt) {
        skipped.push({ userId: user.id, sipCode: plan.sipCode, reason: 'INSUFFICIENT_BALANCE' });
        continue;
      }

      const rawFund = funds.find((f) => f.id === plan.fundId);
      const navObj = rawFund ? await getNav(rawFund) : null;
      const nav = parseFloat(navObj?.nav || plan.currentNav || 100);
      const units = parseFloat((amt / nav).toFixed(4));

      user.availableBalance = parseFloat((user.availableBalance - amt).toFixed(2));
      plan.installmentsPaid = (parseInt(plan.installmentsPaid, 10) || 0) + 1;
      plan.totalInvested = parseFloat(((parseFloat(plan.totalInvested) || 0) + amt).toFixed(2));
      plan.unitsAllocated = parseFloat(((parseFloat(plan.unitsAllocated) || 0) + units).toFixed(4));
      plan.currentNav = nav;
      plan.currentValue = parseFloat((plan.unitsAllocated * nav).toFixed(2));
      plan.nextInstallmentDate = advanceDate(plan.nextInstallmentDate, plan.frequency);

      const txnId = `TXN_SIP_AUTO_${Date.now()}_${plan.id}`;
      if (!Array.isArray(user.transactions)) user.transactions = [];
      user.transactions.unshift({
        id: txnId,
        payment_id: txnId,
        payment_date: new Date().toISOString(),
        description: `Auto-SIP Installment #${plan.installmentsPaid}: ${plan.fundName} (${units} units @ NAV ₹${nav})`,
        debit: amt,
        credit: 0,
        status: 'COMPLETED'
      });

      upsertSipPlanDb(user.id, plan).catch(() => {});
      logAuditEvent({
        userId: user.id,
        action: 'SIP_AUTO_EXECUTED',
        entityType: 'SIP',
        entityId: String(plan.id),
        metadata: { sipCode: plan.sipCode, amount: amt, units, nav }
      }).catch(() => {});

      const summary = {
        userId: user.id,
        sipId: plan.id,
        sipCode: plan.sipCode,
        fundName: plan.fundName,
        amount: amt,
        units,
        nav,
        nextInstallmentDate: plan.nextInstallmentDate
      };
      executed.push(summary);
      marketEvents.emit('sip_executed', summary);
    }
  }

  return { executed, skipped };
}

/**
 * Hydrates due ACTIVE SIPs from MySQL when available, ensures their user session exists,
 * and delegates execution to processDueSips(). Safe no-op if DB is offline.
 */
async function processDueSipsFromDb({ getUserSession, users = [], funds = [], getNav = async (f) => f, today = new Date().toISOString().split('T')[0] } = {}) {
  const dueRows = await listDueActiveSipsDb(today);
  const userMap = new Map();
  for (const u of users) {
    if (u?.id !== undefined) userMap.set(String(u.id), u);
  }
  for (const row of dueRows) {
    const uid = String(row.user_id);
    let user = userMap.get(uid);
    if (!user && typeof getUserSession === 'function') {
      user = await getUserSession(row.user_id);
      if (user) userMap.set(uid, user);
    }
    if (!user) continue;
    if (!Array.isArray(user.sipPlans)) user.sipPlans = [];
    if (!user.sipPlans.some((p) => p.sipCode === row.sip_code)) {
      user.sipPlans.push({
        id: row.id,
        sipCode: row.sip_code,
        fundId: row.fund_id,
        fundName: row.fund_name,
        frequency: row.frequency || 'MONTHLY',
        installmentAmount: Number(row.installment_amount) || 0,
        sipDay: parseInt(row.sip_day, 10) || 10,
        durationMonths: parseInt(row.duration_months, 10) || 36,
        expectedReturn: Number(row.expected_return) || 12,
        status: row.status || 'ACTIVE',
        installmentsPaid: parseInt(row.installments_paid, 10) || 0,
        totalInvested: Number(row.total_invested) || 0,
        unitsAllocated: Number(row.units_allocated) || 0,
        nextInstallmentDate: row.next_installment_date
          ? new Date(row.next_installment_date).toISOString().split('T')[0]
          : today,
        startDate: row.start_date ? new Date(row.start_date).toISOString().split('T')[0] : null
      });
    }
  }
  return processDueSips({
    users: Array.from(userMap.values()),
    funds,
    getNav,
    today
  });
}

module.exports = { processDueSips, processDueSipsFromDb, advanceDate };
