const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');

function createWatchlistRouter({
  db,
  isAdminUserId,
  fetchYahooPrice,
  stocksDatabase,
  getUserSessionData
}) {
  const router = express.Router();

  const resolveSymbols = async (symbols) => {
    const results = [];
    for (const sym of symbols) {
      const data = await fetchYahooPrice(sym);
      if (data) {
        results.push(data);
      } else {
        const local = stocksDatabase.find(s => s.symbol === sym);
        if (local) {
          results.push(local);
        }
      }
    }
    return results;
  };

  router.get('/watchlist', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    try {
      if (isAdminUserId(userId)) {
        throw new Error('Admin personal watchlist uses isolated session store');
      }
      const [rows] = await db.query('SELECT symbol FROM watchlist WHERE user_id=?', [userId]);
      const symbols = rows.map(r => r.symbol);
      const results = await resolveSymbols(symbols);
      res.json({ success: true, data: results });
    } catch (err) {
      console.warn('Failed to fetch watchlist from DB, using in-memory watchlist:', err.message);
      const user = getUserSessionData(userId);
      const symbols = user.watchlist || ['RELIANCE', 'TCS', 'INFY'];
      const results = await resolveSymbols(symbols);
      res.json({ success: true, data: results });
    }
  });

  router.post('/watchlist', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const { symbol } = req.body;
    if (!symbol) return res.status(400).json({ success: false, message: 'Symbol is required' });
    const symClean = symbol.toUpperCase().trim();

    try {
      if (isAdminUserId(userId)) {
        throw new Error('Admin personal watchlist uses isolated session store');
      }
      await db.query('INSERT IGNORE INTO watchlist (user_id, symbol) VALUES (?, ?)', [userId, symClean]);
      res.json({ success: true, message: `${symClean} added to watchlist` });
    } catch (err) {
      console.warn('Failed to add to DB watchlist, adding in-memory:', err.message);
      const user = getUserSessionData(userId);
      if (!user.watchlist) user.watchlist = [];
      if (!user.watchlist.includes(symClean)) {
        user.watchlist.push(symClean);
      }
      res.json({ success: true, message: `${symClean} added to watchlist (Sandbox)` });
    }
  });

  router.delete('/watchlist/:symbol', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const symbol = req.params.symbol.toUpperCase();

    try {
      if (isAdminUserId(userId)) {
        throw new Error('Admin personal watchlist uses isolated session store');
      }
      await db.query('DELETE FROM watchlist WHERE user_id=? AND symbol=?', [userId, symbol]);
      res.json({ success: true, message: `${symbol} removed from watchlist` });
    } catch (err) {
      console.warn('Failed to remove from DB watchlist, removing in-memory:', err.message);
      const user = getUserSessionData(userId);
      if (user.watchlist) {
        user.watchlist = user.watchlist.filter(s => s !== symbol);
      }
      res.json({ success: true, message: `${symbol} removed from watchlist (Sandbox)` });
    }
  });

  return router;
}

module.exports = { createWatchlistRouter };
