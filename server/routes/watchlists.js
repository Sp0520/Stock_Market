const express = require('express');
const crypto = require('crypto');
const { authenticateToken } = require('../middleware/authMiddleware');
const {
  upsertWatchlistGroupDb,
  deleteWatchlistGroupDb,
  listWatchlistGroupsFromDb
} = require('../services/alertsWatchlistsRepo');

const WATCHLIST_GROUPS = new Map(); // userId -> Array<{ id, name, symbols, createdAt }>

const normalizeSymbol = (sym) =>
  String(sym || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();

function ensureUserWatchlists(userId) {
  const key = String(userId);
  if (!WATCHLIST_GROUPS.has(key)) {
    WATCHLIST_GROUPS.set(key, [
      {
        id: 'wl_primary',
        name: 'Primary Watchlist',
        symbols: ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY'],
        isDefault: true,
        createdAt: new Date().toISOString()
      }
    ]);
  }
  return WATCHLIST_GROUPS.get(key);
}

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  const key = String(req.user.id);
  if (!WATCHLIST_GROUPS.has(key)) {
    const fromDb = await listWatchlistGroupsFromDb(req.user.id);
    if (fromDb.length > 0) {
      WATCHLIST_GROUPS.set(key, fromDb);
    }
  }
  const lists = ensureUserWatchlists(req.user.id);
  res.json({ success: true, data: lists });
});

router.post('/', authenticateToken, (req, res) => {
  const lists = ensureUserWatchlists(req.user.id);
  const name = String(req.body?.name || '').trim().slice(0, 40);
  if (!name) {
    return res.status(400).json({ success: false, message: 'Watchlist name is required.' });
  }
  if (lists.length >= 10) {
    return res.status(400).json({ success: false, message: 'Maximum 10 watchlists allowed per user.' });
  }
  const symbols = Array.isArray(req.body?.symbols)
    ? Array.from(new Set(req.body.symbols.map(normalizeSymbol).filter(Boolean)))
    : [];

  const created = {
    id: `wl_${crypto.randomBytes(4).toString('hex')}`,
    name,
    symbols,
    isDefault: false,
    createdAt: new Date().toISOString()
  };
  lists.push(created);
  upsertWatchlistGroupDb(req.user.id, created).catch(() => {});
  res.status(201).json({ success: true, message: `Watchlist "${name}" created.`, data: created });
});

router.put('/:id', authenticateToken, (req, res) => {
  const lists = ensureUserWatchlists(req.user.id);
  const target = lists.find((w) => w.id === req.params.id);
  if (!target) {
    return res.status(404).json({ success: false, message: 'Watchlist not found.' });
  }

  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    target.name = req.body.name.trim().slice(0, 40);
  }
  if (req.body?.addSymbol) {
    const sym = normalizeSymbol(req.body.addSymbol);
    if (sym && !target.symbols.includes(sym)) {
      target.symbols.push(sym);
    }
  }
  if (req.body?.removeSymbol) {
    const sym = normalizeSymbol(req.body.removeSymbol);
    target.symbols = target.symbols.filter((s) => s !== sym);
  }

  upsertWatchlistGroupDb(req.user.id, target).catch(() => {});
  res.json({ success: true, data: target });
});

router.delete('/:id', authenticateToken, (req, res) => {
  const lists = ensureUserWatchlists(req.user.id);
  const idx = lists.findIndex((w) => w.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'Watchlist not found.' });
  }
  if (lists[idx].isDefault || lists.length <= 1) {
    return res.status(400).json({ success: false, message: 'Default watchlist cannot be deleted.' });
  }
  const [removed] = lists.splice(idx, 1);
  deleteWatchlistGroupDb(req.user.id, removed.id).catch(() => {});
  res.json({ success: true, message: `Watchlist "${removed.name}" deleted.`, data: removed });
});

module.exports = router;
