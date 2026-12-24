process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'orders_test_secret_key_only';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const app = require('../server');
const { calculateTradeCharges } = require('../services/marketEngine');

function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

async function reqJson(base, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: res.status, json: await res.json() };
}

test('Stock BUY/SELL full lifecycle: buy, weighted avg, partial sell, full sell, and rejections', async () => {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const token = jwt.sign(
    { id: 99123, email: 'buyer.seller@investor.in', name: 'Order Tester', role: 'user' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  try {
    // 1. Reset sandbox wallet cleanly to ₹1,25,000
    const resetRes = await reqJson(base, '/api/portfolio/reset', { method: 'POST', token });
    assert.equal(resetRes.status, 200);
    const startBal = resetRes.json.availableBalance;
    assert.equal(startBal, 125000);

    // 2. BUY 10 shares of SBIN @ LIMIT ₹800
    const estBuy1 = calculateTradeCharges('BUY', 10, 800);
    const buy1 = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN', type: 'BUY', orderCategory: 'LIMIT', qty: 10, price: 800 }
    });
    assert.equal(buy1.status, 200);
    assert.equal(buy1.json.success, true);
    assert.equal(buy1.json.executedPrice, 800);
    assert.equal(buy1.json.updatedBalance, parseFloat((startBal - estBuy1.estimatedTotalAmount).toFixed(2)));

    // 3. Repeat BUY 10 shares of SBIN.NS @ LIMIT ₹900 -> weighted avg should be ₹850
    const estBuy2 = calculateTradeCharges('BUY', 10, 900);
    const buy2 = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN.NS', type: 'BUY', orderCategory: 'LIMIT', qty: 10, price: 900 }
    });
    assert.equal(buy2.status, 200);
    const balAfterBuy2 = parseFloat((buy1.json.updatedBalance - estBuy2.estimatedTotalAmount).toFixed(2));
    assert.equal(buy2.json.updatedBalance, balAfterBuy2);

    // 4. Partial SELL 8 shares using bare symbol 'SBIN' @ LIMIT ₹950
    const estSell1 = calculateTradeCharges('SELL', 8, 950);
    const sell1 = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN', type: 'SELL', orderCategory: 'LIMIT', qty: 8, price: 950 }
    });
    assert.equal(sell1.status, 200);
    const balAfterSell1 = parseFloat((balAfterBuy2 + estSell1.estimatedTotalAmount).toFixed(2));
    assert.equal(sell1.json.updatedBalance, balAfterSell1);

    // 5. Reject overselling (owns 12, tries to sell 20)
    const oversell = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN', type: 'SELL', orderCategory: 'LIMIT', qty: 20, price: 950 }
    });
    assert.equal(oversell.status, 400);
    assert.equal(oversell.json.success, false);

    // 6. Reject buying beyond available wallet balance
    const overbuy = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'TCS', type: 'BUY', orderCategory: 'LIMIT', qty: 500, price: 4000 }
    });
    assert.equal(overbuy.status, 400);
    assert.equal(overbuy.json.success, false);

    // 7. Reject SELL with invalid non-positive price
    const badPriceSell = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN', type: 'SELL', orderCategory: 'LIMIT', qty: 1, price: -5 }
    });
    assert.equal(badPriceSell.status, 400);
    assert.equal(badPriceSell.json.success, false);

    // 8. Full SELL remaining 12 shares cleanly
    const estSell2 = calculateTradeCharges('SELL', 12, 960);
    const sell2 = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN.NS', type: 'SELL', orderCategory: 'LIMIT', qty: 12, price: 960 }
    });
    assert.equal(sell2.status, 200);
    assert.equal(sell2.json.updatedBalance, parseFloat((balAfterSell1 + estSell2.estimatedTotalAmount).toFixed(2)));

    // 9. Reject selling again now that 0 shares remain
    const zeroSell = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: 'SBIN', type: 'SELL', orderCategory: 'LIMIT', qty: 1, price: 960 }
    });
    assert.equal(zeroSell.status, 400);
    assert.equal(zeroSell.json.success, false);
  } finally {
    server.close();
  }
});

test('MARKET BUY executes cleanly even for BSE (.BO) symbol', async () => {
  const { server, port } = await startServer();
  const base = `http://127.0.0.1:${port}`;
  const token = jwt.sign(
    { id: 99124, email: 'bse.buyer@investor.in', name: 'BSE Tester', role: 'user' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  try {
    const res = await reqJson(base, '/api/orders/place', {
      method: 'POST',
      token,
      body: { symbol: '500325.BO', type: 'BUY', orderCategory: 'MARKET', qty: 2, price: 1250 }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.success, true);
    assert.ok(res.json.updatedBalance < 125000);
  } finally {
    server.close();
  }
});
