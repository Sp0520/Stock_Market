const test = require('node:test');
const assert = require('node:assert/strict');

const { evaluateTradeRisk } = require('../services/tradeCoach');
const {
  generateCopilotReply,
  parseStrategyPrompt,
  runNaturalLanguageStrategy,
  buildNewsDigest
} = require('../services/aiTradeSuite');

const SAMPLE_STOCKS = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy', price: 2500 },
  { symbol: 'TCS', name: 'TCS', sector: 'IT', price: 3800 },
  { symbol: 'INFY', name: 'Infosys', sector: 'IT', price: 1600 }
];

test('evaluateTradeRisk flags high single-stock concentration and cash shortfall', () => {
  const res = evaluateTradeRisk({
    order: { symbol: 'RELIANCE', side: 'BUY', qty: 60, price: 2500 },
    holdings: [],
    availableBalance: 100000,
    stocksDatabase: SAMPLE_STOCKS
  });
  assert.equal(res.valid, true);
  assert.equal(res.riskLevel, 'HIGH');
  assert.ok(res.checks.some((c) => c.id === 'cash_shortfall'));
  assert.ok(res.checks.some((c) => c.id === 'stock_concentration_high'));
});

test('evaluateTradeRisk computes favorable risk-to-reward ratio when SL and target provided', () => {
  const res = evaluateTradeRisk({
    order: { symbol: 'TCS', side: 'BUY', qty: 2, price: 3800, stopLoss: 3700, target: 4100 },
    holdings: [],
    availableBalance: 200000,
    stocksDatabase: SAMPLE_STOCKS
  });
  assert.equal(res.valid, true);
  assert.equal(res.riskRewardRatio, 3);
  assert.ok(res.checks.some((c) => c.id === 'good_rr'));
});

test('generateCopilotReply returns localized fallback replies without GEMINI_API_KEY', async () => {
  const prev = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const en = await generateCopilotReply({
      question: 'Explain STCG vs LTCG tax',
      language: 'en',
      portfolioSummary: { holdingsCount: 2, availableBalance: 50000, healthScore: 72 }
    });
    assert.equal(en.mode, 'RULE_BASED_SANDBOX');
    assert.match(en.reply, /STCG/i);

    const hi = await generateCopilotReply({
      question: 'पोर्टफोलियो कैसा है',
      language: 'hi',
      portfolioSummary: { holdingsCount: 2, availableBalance: 50000, healthScore: 72, topSector: 'IT', topSectorPct: 45 }
    });
    assert.equal(hi.language, 'hi');
    assert.match(hi.reply, /पोर्टफोलियो/);

    const gu = await generateCopilotReply({
      question: 'મારો પોર્ટફોલિયો',
      language: 'gu',
      portfolioSummary: { holdingsCount: 0, availableBalance: 125000 }
    });
    assert.equal(gu.language, 'gu');
    assert.match(gu.reply, /પોર્ટફોલિયો/);
  } finally {
    if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
  }
});

test('parseStrategyPrompt extracts symbol, strategy, duration, and capital', () => {
  const parsed = parseStrategyPrompt(
    'Test buying TCS when RSI is below 30 over 6 months with ₹2 lakh',
    SAMPLE_STOCKS
  );
  assert.equal(parsed.symbol, 'TCS');
  assert.equal(parsed.strategy, 'RSI_MEAN_REVERSION');
  assert.equal(parsed.days, 180);
  assert.equal(parsed.initialCapital, 200000);
});

test('runNaturalLanguageStrategy executes backtest end-to-end', () => {
  const output = runNaturalLanguageStrategy({
    prompt: 'Backtest INFY MACD crossover for 180 days with ₹1 lakh',
    stocksDatabase: SAMPLE_STOCKS
  });
  assert.equal(output.parsed.symbol, 'INFY');
  assert.equal(output.parsed.strategy, 'MACD_SIGNAL');
  assert.ok(output.result && typeof output.result.totalReturnPct === 'number');
});

test('buildNewsDigest scores sentiment and caches repeated queries', () => {
  const news = [
    { title: 'RELIANCE profit beats estimates with strong growth', source: 'Wire' },
    { title: 'RELIANCE expansion rally boosts market inflows', source: 'Wire' }
  ];
  const first = buildNewsDigest({ symbol: 'RELIANCE', newsItems: news, forceRefresh: true });
  assert.equal(first.overallSentiment, 'POSITIVE');
  assert.equal(first.cached, false);
  const second = buildNewsDigest({ symbol: 'RELIANCE', newsItems: news });
  assert.equal(second.cached, true);
});
