const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateTradeCharges } = require('../services/marketEngine');
const { generateAiInsights } = require('../services/aiEngine');

test('calculateTradeCharges computes Indian statutory BUY charges accurately', () => {
  const res = calculateTradeCharges('BUY', 10, 1000); // ₹10,000 turnover
  assert.equal(res.turnover, 10000);
  assert.equal(res.brokerage, 3); // 0.03% capped at ₹20
  assert.equal(res.stt, 10); // 0.1%
  assert.equal(res.stampDuty, 1.5); // 0.015% on BUY
  assert.ok(res.estimatedTotalAmount > res.turnover);
  assert.equal(res.estimatedTotalAmount, Number((res.turnover + res.totalCharges).toFixed(2)));
});

test('calculateTradeCharges caps brokerage at ₹20 and omits stamp duty on SELL', () => {
  const res = calculateTradeCharges('sell', 100, 2000); // ₹2,00,000 turnover
  assert.equal(res.brokerage, 20);
  assert.equal(res.stampDuty, 0);
  assert.ok(res.estimatedTotalAmount < res.turnover);
  assert.equal(res.estimatedTotalAmount, Number((res.turnover - res.totalCharges).toFixed(2)));
});

test('generateAiInsights returns starter diagnosis for empty portfolio', () => {
  const result = generateAiInsights({ holdings: [] }, []);
  assert.equal(result.isDynamic, true);
  assert.equal(result.portfolioHealth.status, 'STARTER PORTFOLIO');
  assert.equal(result.portfolioHealth.totalAnalyzedValue, 0);
  assert.ok(result.portfolioHealth.insights.length > 0);
});

test('generateAiInsights computes real sector weights & detects concentration risk', () => {
  const stocks = [
    { symbol: 'TCS.NS', name: 'TCS', sector: 'Information Technology', price: 4000, changePercent: 1.5 },
    { symbol: 'INFY.NS', name: 'Infosys', sector: 'Information Technology', price: 1800, changePercent: -0.4 },
    { symbol: 'HDFCBANK.NS', name: 'HDFC Bank', sector: 'Banking', price: 1700, changePercent: 0.9 },
    { symbol: 'SUNPHARMA.NS', name: 'Sun Pharma', sector: 'Pharma', price: 1900, changePercent: 2.1 }
  ];

  // Heavily concentrated in IT (100%)
  const concentrated = generateAiInsights({ holdings: [{ symbol: 'TCS', qty: 10 }] }, stocks);
  assert.equal(concentrated.portfolioHealth.sectorBreakdown.length, 1);
  assert.equal(concentrated.portfolioHealth.sectorBreakdown[0].percentage, 100);
  assert.equal(concentrated.portfolioHealth.riskRating, 'HIGH CONCENTRATION RISK');
  assert.ok(concentrated.portfolioHealth.insights.some((i) => i.includes('concentration')));

  // Well diversified across 3 sectors
  const diversified = generateAiInsights(
    {
      holdings: [
        { symbol: 'TCS', qty: 5 },
        { symbol: 'HDFCBANK', qty: 12 },
        { symbol: 'SUNPHARMA', qty: 10 }
      ]
    },
    stocks
  );
  assert.equal(diversified.portfolioHealth.sectorBreakdown.length, 3);
  assert.ok(diversified.portfolioHealth.score > concentrated.portfolioHealth.score);
  assert.ok(diversified.recommendations.length > 0);
  assert.equal(diversified.marketSentiment.advancers, 3);
  assert.equal(diversified.marketSentiment.decliners, 1);
});
