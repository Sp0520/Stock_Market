const express = require('express');
const { optionalAuthenticateToken } = require('../middleware/authMiddleware');
const {
  DISCLAIMER,
  createPaperBot,
  listPaperBots,
  stopPaperBot,
  deletePaperBot,
  stepPaperBot,
  buildStrategyLeaderboard
} = require('../services/paperAutoBot');

function createPaperBotRouter({ stocksDatabase = [], calculateTradeCharges } = {}) {
  const router = express.Router();

  const getUserKey = (req) => (req.user?.id ? `user_${req.user.id}` : 'guest_sandbox');

  router.get('/', optionalAuthenticateToken, (req, res) => {
    const bots = listPaperBots(getUserKey(req));
    res.json({ success: true, mode: 'SANDBOX_PAPER_ONLY', disclaimer: DISCLAIMER, data: bots });
  });

  router.post('/start', optionalAuthenticateToken, (req, res) => {
    try {
      const bot = createPaperBot({
        userKey: getUserKey(req),
        config: req.body || {},
        stocksDatabase
      });
      res.status(201).json({ success: true, data: bot, disclaimer: DISCLAIMER });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.post('/:id/step', optionalAuthenticateToken, (req, res) => {
    const bots = listPaperBots(getUserKey(req));
    const bot = bots.find((b) => b.id === req.params.id);
    if (!bot) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }
    const result = stepPaperBot({
      bot,
      simulatedPrice: req.body?.price ?? null,
      calculateTradeCharges
    });
    res.json({ success: true, ...result, disclaimer: DISCLAIMER });
  });

  router.post('/:id/stop', optionalAuthenticateToken, (req, res) => {
    const bot = stopPaperBot(getUserKey(req), req.params.id);
    if (!bot) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }
    res.json({ success: true, data: bot });
  });

  router.delete('/:id', optionalAuthenticateToken, (req, res) => {
    const removed = deletePaperBot(getUserKey(req), req.params.id);
    if (!removed) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }
    res.json({ success: true, deleted: true });
  });

  router.get('/leaderboard', (req, res) => {
    const data = buildStrategyLeaderboard({
      symbol: req.query?.symbol || 'RELIANCE',
      days: req.query?.days || 180,
      initialCapital: req.query?.capital || 100000,
      stocksDatabase
    });
    res.json({ success: true, data });
  });

  return router;
}

module.exports = { createPaperBotRouter };
