const express = require('express');
const { runBacktest, generateDeterministicCandles } = require('../services/backtestEngine');

function createBacktestRouter({ stocksDatabase = [] } = {}) {
  const router = express.Router();

  router.post('/backtest', (req, res) => {
    try {
      const symbol = String(req.body?.symbol || 'RELIANCE').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
      const strategy = String(req.body?.strategy || 'SMA_CROSS').toUpperCase().trim();
      const initialCapital = Number(req.body?.initialCapital || 100000);
      const days = Math.min(365, Math.max(45, Number(req.body?.days || 180)));

      let candles = Array.isArray(req.body?.candles) && req.body.candles.length >= 30
        ? req.body.candles
        : null;

      if (!candles) {
        const stock = stocksDatabase.find((s) => s.symbol === symbol);
        const basePrice = stock?.price || 1250;
        candles = generateDeterministicCandles(basePrice, days);
      }

      const result = runBacktest({ candles, strategy, initialCapital });
      res.json({
        success: true,
        symbol,
        data: result
      });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  return router;
}

module.exports = { createBacktestRouter };
