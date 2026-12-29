const test = require('node:test');
const assert = require('node:assert/strict');

const {
  updateTrailingStop,
  createPaperBot,
  stepPaperBot,
  deletePaperBot,
  buildStrategyLeaderboard,
  persistPaperBotDb,
  deletePaperBotDb,
  hydratePaperBotsFromDb
} = require('../services/paperAutoBot');
const { generateNewsDigestWithAi } = require('../services/aiTradeSuite');

const SAMPLE_STOCKS = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy', price: 2500 },
  { symbol: 'TCS', name: 'TCS', sector: 'IT', price: 3800 }
];

test('updateTrailingStop ratchets stop upward on new peak and never lowers it', () => {
  const first = updateTrailingStop({
    entryPrice: 1000,
    peakPrice: 1000,
    currentPrice: 1050,
    stopLossPct: 2,
    trailingStopPct: 1.5
  });
  assert.equal(first.peakPrice, 1050);
  assert.equal(first.stopPrice, 1034.25);
  assert.equal(first.trailingActive, true);

  const pullback = updateTrailingStop({
    entryPrice: 1000,
    peakPrice: first.peakPrice,
    currentPrice: 1038,
    stopLossPct: 2,
    trailingStopPct: 1.5,
    currentStopPrice: first.stopPrice
  });
  assert.equal(pullback.peakPrice, 1050);
  assert.equal(pullback.stopPrice, 1034.25);
});

test('stepPaperBot enters paper position, exits on target, and enforces daily kill switch', () => {
  const userKey = `test_bot_${Date.now()}`;
  const bot = createPaperBot({
    userKey,
    config: {
      symbol: 'RELIANCE',
      strategy: 'RSI_MEAN_REVERSION',
      capitalPerTrade: 50000,
      stopLossPct: 5,
      targetPct: 4,
      trailingStopPct: 2,
      maxDailyLoss: 1000,
      seedPrice: 1000
    },
    stocksDatabase: SAMPLE_STOCKS
  });

  try {
    // 1. Flat -> Entry
    const s1 = stepPaperBot({ bot, simulatedPrice: 1000 });
    assert.equal(s1.event, 'ENTRY');
    assert.ok(bot.position);

    // 2. Price hits target (+4%) -> Exit profit
    const s2 = stepPaperBot({ bot, simulatedPrice: 1050 });
    assert.equal(s2.event, 'EXIT');
    assert.ok(bot.realizedPnl > 0);
    assert.equal(bot.winningTrades, 1);

    // 3. Re-enter and crash to trigger daily kill switch
    const s3 = stepPaperBot({ bot, simulatedPrice: 1000 });
    assert.equal(s3.event, 'ENTRY');
    const s4 = stepPaperBot({ bot, simulatedPrice: 900 });
    assert.equal(s4.event, 'KILL_SWITCH');
    assert.equal(bot.status, 'KILLED_DAILY_LOSS');
  } finally {
    deletePaperBot(userKey, bot.id);
  }
});

test('buildStrategyLeaderboard ranks all 4 strategies with monthly returns', () => {
  const lb = buildStrategyLeaderboard({
    symbol: 'RELIANCE',
    days: 180,
    initialCapital: 100000,
    stocksDatabase: SAMPLE_STOCKS
  });
  assert.equal(lb.symbol, 'RELIANCE');
  assert.equal(lb.strategies.length, 4);
  assert.equal(lb.strategies[0].rank, 1);
  assert.ok(lb.strategies[0].totalReturnPct >= lb.strategies[1].totalReturnPct);
  assert.ok(Array.isArray(lb.monthlyReturns) && lb.monthlyReturns.length > 0);
});

test('paper bot DB helpers skip cleanly when DB is disabled', async () => {
  const saved = await persistPaperBotDb('guest', { id: 'bot_1' });
  const deleted = await deletePaperBotDb('guest', 'bot_1');
  const hydrated = await hydratePaperBotsFromDb('guest_offline_check');
  assert.equal(saved, false);
  assert.equal(deleted, false);
  assert.ok(Array.isArray(hydrated));
});

test('generateNewsDigestWithAi falls back cleanly to rule-based mode without GEMINI_API_KEY', async () => {
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const out = await generateNewsDigestWithAi({
      symbol: 'TCS',
      newsItems: [{ title: 'TCS wins strong growth deal', source: 'Wire' }],
      forceRefresh: true
    });
    assert.equal(out.summaryMode, 'RULE_BASED');
    assert.equal(out.overallSentiment, 'POSITIVE');
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
});
