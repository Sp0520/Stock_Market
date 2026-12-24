process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'phase11_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { computePortfolioXirr } = require('../services/xirrService');
const { hydrateUserExtendedDataFromDb } = require('../services/portfolioHydrator');
const { processDueSips, advanceDate } = require('../services/sipScheduler');
const { deleteMutualFundHoldingDb } = require('../services/dataRepo');

test('computePortfolioXirr returns accurate annualized returns and handles edge cases', () => {
  assert.equal(computePortfolioXirr({ totalInvested: 0, currentValue: 100 }), null);
  // Under 30 days -> simple return %
  const shortRet = computePortfolioXirr({
    totalInvested: 10000,
    currentValue: 11000,
    earliestDate: new Date(Date.now() - 10 * 86400000).toISOString()
  });
  assert.equal(shortRet, 10);

  // Exactly 1 year doubled -> ~100% CAGR
  const oneYear = computePortfolioXirr({
    totalInvested: 10000,
    currentValue: 20000,
    earliestDate: '2025-12-24T00:00:00Z',
    now: '2026-12-24T00:00:00Z'
  });
  assert.ok(oneYear > 99 && oneYear < 101, `Expected ~100%, got ${oneYear}`);
});

test('hydrateUserExtendedDataFromDb and deleteMutualFundHoldingDb fall back cleanly offline', async () => {
  const user = { id: 123, mfHoldings: [{ fundId: 'mf-1' }], sipPlans: [], ipoApplications: [], bankAccounts: [] };
  const hydrated = await hydrateUserExtendedDataFromDb(123, user);
  assert.equal(hydrated.mfHoldings.length, 1);

  const deleted = await deleteMutualFundHoldingDb(123, 'mf-1');
  assert.equal(deleted, false);
});

test('processDueSips executes due active SIPs, skips paused/not-due/insufficient balance', async () => {
  const users = [
    {
      id: 1,
      availableBalance: 6000,
      transactions: [],
      sipPlans: [
        { id: 1, sipCode: 'SIP-DUE', fundId: 'mf-1', fundName: 'Flexi Cap', frequency: 'MONTHLY', installmentAmount: 5000, status: 'ACTIVE', installmentsPaid: 1, totalInvested: 5000, unitsAllocated: 50, currentNav: 100, nextInstallmentDate: '2026-12-20' },
        { id: 2, sipCode: 'SIP-LOW', fundId: 'mf-1', fundName: 'Flexi Cap', frequency: 'MONTHLY', installmentAmount: 5000, status: 'ACTIVE', installmentsPaid: 1, totalInvested: 5000, unitsAllocated: 50, currentNav: 100, nextInstallmentDate: '2026-12-20' },
        { id: 3, sipCode: 'SIP-PAUSE', fundId: 'mf-1', fundName: 'Flexi Cap', frequency: 'MONTHLY', installmentAmount: 1000, status: 'PAUSED', installmentsPaid: 1, totalInvested: 1000, unitsAllocated: 10, currentNav: 100, nextInstallmentDate: '2026-12-20' },
        { id: 4, sipCode: 'SIP-FUT', fundId: 'mf-1', fundName: 'Flexi Cap', frequency: 'MONTHLY', installmentAmount: 1000, status: 'ACTIVE', installmentsPaid: 1, totalInvested: 1000, unitsAllocated: 10, currentNav: 100, nextInstallmentDate: '2027-01-15' }
      ]
    }
  ];

  const { executed, skipped } = await processDueSips({
    users,
    funds: [{ id: 'mf-1', nav: 100 }],
    today: '2026-12-24'
  });

  assert.equal(executed.length, 1);
  assert.equal(executed[0].sipCode, 'SIP-DUE');
  assert.equal(users[0].availableBalance, 1000);
  assert.equal(users[0].sipPlans[0].installmentsPaid, 2);
  assert.equal(users[0].sipPlans[0].nextInstallmentDate, advanceDate('2026-12-20', 'MONTHLY'));
  assert.equal(skipped.length, 1);
  assert.equal(skipped[0].sipCode, 'SIP-LOW');
  assert.equal(skipped[0].reason, 'INSUFFICIENT_BALANCE');
});

test('GET /api/admin/health-check reports secret persistence flags without leaking secrets', async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const token = jwt.sign(
      { id: 9001, email: 'admin@finnexa.in', name: 'Admin', role: 'admin' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/health-check`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes(process.env.JWT_SECRET), false, 'Must never leak secret value');
    const json = JSON.parse(text);
    assert.ok(json.checks.some((c) => c.id === 'jwt_secret'));
    assert.ok(json.checks.some((c) => c.id === 'encryption_key'));
  } finally {
    server.close();
  }
});

test('Phase 11 UI upgrades exist (floating MF compare bar & CanvasChart trade markers)', () => {
  const root = path.resolve(__dirname, '../..');
  const mf = fs.readFileSync(path.join(root, 'client/src/components/mutualfunds/MutualFundsView.jsx'), 'utf8');
  assert.match(mf, /Compare Side-by-Side/);
  const chart = fs.readFileSync(path.join(root, 'client/src/components/dashboard/CanvasChart.jsx'), 'utf8');
  assert.match(chart, /tradeMarkers/);
});
