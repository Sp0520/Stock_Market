const express = require('express');
const { optionalAuthenticateToken } = require('../middleware/authMiddleware');
const {
  DISCLAIMER,
  createPaperBot,
  listPaperBots,
  stopPaperBot,
  resumePaperBot,
  deletePaperBot,
  stepPaperBot,
  buildStrategyLeaderboard,
  persistPaperBotDb,
  deletePaperBotDb,
  hydratePaperBotsFromDb
} = require('../services/paperAutoBot');
const { notifyPaperBotKillSwitch } = require('../services/notificationService');

function createPaperBotRouter({ stocksDatabase = [], calculateTradeCharges, fetchYahooPrice } = {}) {
  const router = express.Router();

  const getUserKey = (req) => (req.user?.id ? `user_${req.user.id}` : 'guest_sandbox');

  router.get('/', optionalAuthenticateToken, async (req, res) => {
    const userKey = getUserKey(req);
    const bots = await hydratePaperBotsFromDb(userKey);
    res.json({ success: true, mode: 'SANDBOX_PAPER_ONLY', disclaimer: DISCLAIMER, data: bots });
  });

  router.post('/start', optionalAuthenticateToken, async (req, res) => {
    try {
      const userKey = getUserKey(req);
      await hydratePaperBotsFromDb(userKey);
      const bot = createPaperBot({
        userKey,
        config: req.body || {},
        stocksDatabase
      });
      await persistPaperBotDb(userKey, bot);
      res.status(201).json({ success: true, data: bot, disclaimer: DISCLAIMER });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.post('/:id/step', optionalAuthenticateToken, async (req, res) => {
    const userKey = getUserKey(req);
    const bots = await hydratePaperBotsFromDb(userKey);
    const bot = bots.find((b) => b.id === req.params.id);
    if (!bot) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }

    let priceToUse = req.body?.price ?? null;
    let priceSource = priceToUse !== null ? 'CUSTOM' : 'SIMULATED_WAVE';

    // Pull live quote when caller doesn't supply an explicit test price
    if (priceToUse === null && req.body?.useLivePrice !== false && typeof fetchYahooPrice === 'function') {
      try {
        const live = await fetchYahooPrice(bot.symbol);
        if (live?.price && Number(live.price) > 0) {
          priceToUse = Number(live.price);
          priceSource = 'LIVE_QUOTE';
        }
      } catch {
        // Fallback smoothly to deterministic simulated wave
      }
    }

    const result = stepPaperBot({
      bot,
      simulatedPrice: priceToUse,
      calculateTradeCharges
    });
    await persistPaperBotDb(userKey, result.bot);
    if (result.event === 'KILL_SWITCH' && req.user?.email) {
      notifyPaperBotKillSwitch(result.bot, req.user.email).catch(() => {});
    }
    res.json({ success: true, priceSource, ...result, disclaimer: DISCLAIMER });
  });

  router.post('/:id/stop', optionalAuthenticateToken, async (req, res) => {
    const userKey = getUserKey(req);
    await hydratePaperBotsFromDb(userKey);
    const bot = stopPaperBot(userKey, req.params.id);
    if (!bot) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }
    await persistPaperBotDb(userKey, bot);
    res.json({ success: true, data: bot });
  });

  router.post('/:id/resume', optionalAuthenticateToken, async (req, res) => {
    try {
      const userKey = getUserKey(req);
      await hydratePaperBotsFromDb(userKey);
      const bot = resumePaperBot(userKey, req.params.id, {
        resetKillSwitch: Boolean(req.body?.resetKillSwitch)
      });
      if (!bot) {
        return res.status(404).json({ success: false, message: 'Paper bot not found.' });
      }
      await persistPaperBotDb(userKey, bot);
      res.json({ success: true, data: bot });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.delete('/:id', optionalAuthenticateToken, async (req, res) => {
    const userKey = getUserKey(req);
    await hydratePaperBotsFromDb(userKey);
    const removed = deletePaperBot(userKey, req.params.id);
    if (!removed) {
      return res.status(404).json({ success: false, message: 'Paper bot not found.' });
    }
    await deletePaperBotDb(userKey, req.params.id);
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
