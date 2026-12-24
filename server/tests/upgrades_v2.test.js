process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'upgrades_v2_test_jwt_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const jwt = require('jsonwebtoken');

const app = require('../server');
const {
  sendAlertNotificationEmail,
  notifyPriceAlertFired,
  setNotificationTransporterForTests
} = require('../services/notificationService');
const {
  createBracketOrder,
  listTriggerOrders,
  evaluateTriggersAgainstPrices,
  resetTriggerStoreForTests
} = require('../services/orderTriggers');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function makeAuthToken(user = { id: 888, email: 'v2@finnexa.in', role: 'user' }) {
  return jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test('notificationService skips when SMTP/recipient missing and sends with mock transporter', async () => {
  const noRecipient = await sendAlertNotificationEmail({ to: null, subject: 'Test', text: 'Body' });
  assert.equal(noRecipient.skipped, true);
  assert.equal(noRecipient.reason, 'NO_RECIPIENT');

  const noSmtp = await sendAlertNotificationEmail({ to: 'user@example.com', subject: 'Test', text: 'Body' });
  assert.equal(noSmtp.sent, false);

  const sentPayloads = [];
  setNotificationTransporterForTests({
    sendMail: async (mail) => {
      sentPayloads.push(mail);
      return { messageId: 'mock-msg-1' };
    }
  });

  try {
    const res = await notifyPriceAlertFired(
      { symbol: 'RELIANCE', condition: 'ABOVE', targetPrice: 2500, triggeredPrice: 2515 },
      'trader@example.com'
    );
    assert.equal(res.sent, true);
    assert.equal(res.messageId, 'mock-msg-1');
    assert.equal(sentPayloads.length, 1);
    assert.match(sentPayloads[0].subject, /RELIANCE/);
  } finally {
    setNotificationTransporterForTests(null);
  }
});

test('createBracketOrder creates OCO pair and auto-cancels sibling leg on trigger', () => {
  resetTriggerStoreForTests();
  const userId = 'oco_user_1';

  assert.throws(
    () => createBracketOrder({ userId, symbol: 'TCS', side: 'SELL', qty: 5, targetPrice: 3500, stopLossPrice: 3600 }),
    /targetPrice must be greater than stopLossPrice/
  );

  const bracket = createBracketOrder({
    userId,
    symbol: 'TCS',
    side: 'SELL',
    qty: 5,
    targetPrice: 4100,
    stopLossPrice: 3700,
    autoExecute: false
  });

  assert.ok(bracket.ocoGroupId.startsWith('OCO_'));
  assert.equal(bracket.targetOrder.ocoGroupId, bracket.ocoGroupId);
  assert.equal(bracket.stopLossOrder.ocoGroupId, bracket.ocoGroupId);

  // Trigger the target leg
  const triggered = evaluateTriggersAgainstPrices([{ symbol: 'TCS', price: 4120 }]);
  assert.equal(triggered.length, 1);
  assert.equal(triggered[0].id, bracket.targetOrder.id);

  const orders = listTriggerOrders(userId);
  const slLeg = orders.find((o) => o.id === bracket.stopLossOrder.id);
  assert.equal(slLeg.status, 'CANCELLED');
  assert.equal(slLeg.cancelReason, 'OCO_SIBLING_TRIGGERED');

  resetTriggerStoreForTests();
});

test('HTTP POST /api/orders/triggers/bracket creates OCO bracket', async () => {
  resetTriggerStoreForTests();
  const { server, baseUrl } = await startTestServer();
  try {
    const token = makeAuthToken();
    const res = await fetch(`${baseUrl}/api/orders/triggers/bracket`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        symbol: 'INFY',
        side: 'SELL',
        qty: 10,
        targetPrice: 1800,
        stopLossPrice: 1500
      })
    });
    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.success, true);
    assert.ok(json.data.ocoGroupId);
    assert.equal(json.data.targetOrder.symbol, 'INFY');
  } finally {
    resetTriggerStoreForTests();
    server.close();
  }
});

test('HTTP /api/watchlists supports multi-watchlist CRUD and protects default list', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const token = makeAuthToken({ id: 991, email: 'wl@finnexa.in', role: 'user' });
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    };

    const listRes = await fetch(`${baseUrl}/api/watchlists`, { headers });
    const listJson = await listRes.json();
    assert.equal(listJson.success, true);
    assert.equal(listJson.data[0].id, 'wl_primary');

    const createRes = await fetch(`${baseUrl}/api/watchlists`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Swing Ideas', symbols: ['TATAMOTORS.NS'] })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.deepEqual(created.data.symbols, ['TATAMOTORS']);

    const putRes = await fetch(`${baseUrl}/api/watchlists/${created.data.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ addSymbol: 'SBIN', name: 'Swing Picks' })
    });
    const updated = await putRes.json();
    assert.equal(updated.data.name, 'Swing Picks');
    assert.deepEqual(updated.data.symbols, ['TATAMOTORS', 'SBIN']);

    const delDefault = await fetch(`${baseUrl}/api/watchlists/wl_primary`, { method: 'DELETE', headers });
    assert.equal(delDefault.status, 400);

    const delCustom = await fetch(`${baseUrl}/api/watchlists/${created.data.id}`, { method: 'DELETE', headers });
    assert.equal(delCustom.status, 200);
  } finally {
    server.close();
  }
});
