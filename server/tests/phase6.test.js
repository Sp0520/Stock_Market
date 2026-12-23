const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
const {
  normalizeTickPayload,
  ingestBrokerTicks,
  getBrokerFeedStatus,
  disconnectBrokerFeed
} = require('../services/brokerFeedBridge');
const { marketEvents } = require('../services/marketEngine');
const app = require('../server');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  disconnectBrokerFeed();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('normalizeTickPayload supports DHAN, UPSTOX, and ZERODHA formats', () => {
  const dhan = normalizeTickPayload('DHAN', { tradingSymbol: 'RELIANCE', LTP: 2950, close: 2900 });
  assert.equal(dhan.symbol, 'RELIANCE');
  assert.equal(dhan.price, 2950);
  assert.equal(dhan.change, 50);

  const upstox = normalizeTickPayload('UPSTOX', { instrument_key: 'NSE_EQ|TCS', ltpc: { ltp: 4100, cp: 4000 } });
  assert.equal(upstox.symbol, 'TCS');
  assert.equal(upstox.changePercent, 2.5);

  const zerodha = normalizeTickPayload('ZERODHA', { tradingsymbol: 'INFY', last_price: 1850, ohlc: { close: 1800 } });
  assert.equal(zerodha.symbol, 'INFY');
  assert.equal(zerodha.change, 50);

  assert.equal(normalizeTickPayload('UNKNOWN', { symbol: 'X', price: 100 }), null);
  assert.equal(normalizeTickPayload('DHAN', { tradingSymbol: 'BAD', LTP: -5 }), null);
});

test('ingestBrokerTicks broadcasts BROKER_LIVE tick onto marketEvents', () => {
  let received = null;
  const listener = (payload) => { received = payload; };
  marketEvents.once('tick', listener);

  const count = ingestBrokerTicks('ZERODHA', [
    { tradingsymbol: 'HDFCBANK', last_price: 1720, ohlc: { close: 1700 } }
  ]);
  assert.equal(count, 1);
  assert.ok(received);
  assert.equal(received.dataMode, 'BROKER_LIVE');
  assert.equal(received.stocks[0].symbol, 'HDFCBANK');
  assert.equal(getBrokerFeedStatus().mode, 'BROKER_LIVE');
});

test('GET /api/broker/feed/status returns supported brokers and feed state', async () => {
  disconnectBrokerFeed();
  const res = await fetch(`${baseUrl}/api/broker/feed/status`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);
  assert.deepEqual(json.supportedBrokers, ['DHAN', 'UPSTOX', 'ZERODHA']);
  assert.equal(json.mode, 'SIMULATED_FALLBACK');
});
