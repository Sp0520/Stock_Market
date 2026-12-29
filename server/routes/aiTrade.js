const express = require('express');
const { optionalAuthenticateToken } = require('../middleware/authMiddleware');
const { evaluateTradeRisk } = require('../services/tradeCoach');
const {
  generateCopilotReply,
  runNaturalLanguageStrategy,
  generateNewsDigestWithAi
} = require('../services/aiTradeSuite');

function createAiTradeRouter({
  getUserSessionData,
  stocksDatabase = [],
  marketNews = [],
  calculateTradeCharges,
  generateAiInsights
} = {}) {
  const router = express.Router();

  const resolveUserContext = (req) => {
    if (!req.user || typeof getUserSessionData !== 'function') {
      return { holdings: [], availableBalance: 125000 };
    }
    const user = getUserSessionData(req.user.id) || {};
    const holdings = (user.holdings || []).map((h) => ({
      symbol: String(h.stock_name || h.symbol || '').replace(/\.NS$|\.BO$/i, ''),
      qty: parseInt(h.qty, 10) || 0,
      avgPrice: Number(h.purchase_price || h.avgPrice || 0)
    }));
    return {
      holdings,
      availableBalance: Number(user.availableBalance ?? user.balance ?? 125000)
    };
  };

  // 1. Pre-Trade Risk Coach
  router.post('/trade-check', optionalAuthenticateToken, (req, res) => {
    const { holdings, availableBalance } = resolveUserContext(req);
    const analysis = evaluateTradeRisk({
      order: req.body || {},
      holdings,
      availableBalance,
      stocksDatabase,
      calculateTradeCharges
    });
    res.json({ success: true, data: analysis });
  });

  // 2. AI Trade Copilot Chat
  router.post('/copilot', optionalAuthenticateToken, async (req, res) => {
    try {
      const { holdings, availableBalance } = resolveUserContext(req);
      let portfolioHealth = { score: 50, diversificationScore: '0.0 / 10', sectorBreakdown: [] };
      if (typeof generateAiInsights === 'function') {
        const insights = generateAiInsights({ holdings }, stocksDatabase);
        if (insights?.portfolioHealth) portfolioHealth = insights.portfolioHealth;
      }
      const topSectorObj = (portfolioHealth.sectorBreakdown || [])[0];
      const portfolioSummary = {
        holdingsCount: holdings.length,
        availableBalance,
        healthScore: portfolioHealth.score ?? 50,
        diversificationScore: portfolioHealth.diversificationScore || '0.0 / 10',
        topSector: topSectorObj?.sector || 'None',
        topSectorPct: topSectorObj?.percentage ?? 0
      };

      const result = await generateCopilotReply({
        question: req.body?.question,
        language: req.body?.language || 'en',
        portfolioSummary
      });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  // 3. Natural-Language Strategy Tester
  router.post('/strategy-parse', (req, res) => {
    try {
      const output = runNaturalLanguageStrategy({
        prompt: req.body?.prompt,
        stocksDatabase
      });
      res.json({ success: true, ...output });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  // 4. Cached AI News Sentiment Digest (uses Gemini summary when GEMINI_API_KEY is set)
  router.post('/news-digest', async (req, res) => {
    const symbol = String(req.body?.symbol || 'NIFTY');
    const suppliedNews = Array.isArray(req.body?.news) && req.body.news.length > 0
      ? req.body.news
      : marketNews;
    const digest = await generateNewsDigestWithAi({
      symbol,
      newsItems: suppliedNews,
      forceRefresh: Boolean(req.body?.forceRefresh)
    });
    res.json({ success: true, data: digest });
  });

  return router;
}

module.exports = { createAiTradeRouter };
