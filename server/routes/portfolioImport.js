const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');
const { logAuditEvent, getClientIp } = require('../services/auditService');

function parseHoldingsCsv(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('CSV must include a header row and at least one holding row.');
  }

  const splitCsvLine = (line) => {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells.map((c) => c.replace(/^"|"$/g, '').trim());
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const findCol = (candidates) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const symIdx = findCol(['instrument', 'symbol', 'ticker', 'stock', 'trading symbol']);
  const qtyIdx = findCol(['qty', 'quantity', 'shares', 'net qty']);
  const avgIdx = findCol(['avg', 'average', 'buy price', 'avg cost', 'price']);

  if (symIdx === -1 || qtyIdx === -1 || avgIdx === -1) {
    throw new Error('CSV header must contain Symbol/Instrument, Qty/Quantity, and Avg/Price columns.');
  }

  const parsed = [];
  const errors = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]);
    const rawSym = cols[symIdx] || '';
    const cleanSym = rawSym.toUpperCase().replace(/\.NS$|\.BO$|-EQ$/i, '').trim();
    const qty = Number(String(cols[qtyIdx] || '').replace(/,/g, ''));
    const avgPrice = Number(String(cols[avgIdx] || '').replace(/[₹,]/g, ''));

    if (!cleanSym || !/^[A-Z0-9._-]{1,20}$/.test(cleanSym)) {
      errors.push({ row: i + 1, reason: `Invalid symbol "${rawSym}"` });
      continue;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      errors.push({ row: i + 1, symbol: cleanSym, reason: `Invalid quantity "${cols[qtyIdx]}"` });
      continue;
    }
    if (!Number.isFinite(avgPrice) || avgPrice <= 0) {
      errors.push({ row: i + 1, symbol: cleanSym, reason: `Invalid avg price "${cols[avgIdx]}"` });
      continue;
    }

    parsed.push({
      symbol: cleanSym,
      qty,
      avgPrice: Number(avgPrice.toFixed(2))
    });
  }

  if (parsed.length === 0) {
    throw new Error(errors[0]?.reason || 'No valid holdings rows found in CSV.');
  }

  return { holdings: parsed, skipped: errors };
}

function createPortfolioImportRouter({ getUserSessionData, stocksDatabase = [] } = {}) {
  const router = express.Router();

  router.post('/portfolio/import', authenticateToken, async (req, res) => {
    try {
      const dryRun = Boolean(req.body?.dryRun);
      let holdings = [];
      let skipped = [];

      if (typeof req.body?.csv === 'string' && req.body.csv.trim()) {
        const result = parseHoldingsCsv(req.body.csv);
        holdings = result.holdings;
        skipped = result.skipped;
      } else if (Array.isArray(req.body?.holdings) && req.body.holdings.length > 0) {
        for (let i = 0; i < req.body.holdings.length; i += 1) {
          const item = req.body.holdings[i];
          const cleanSym = String(item?.symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();
          const qty = Number(item?.qty);
          const avgPrice = Number(item?.avgPrice);
          if (!cleanSym || !Number.isInteger(qty) || qty <= 0 || !Number.isFinite(avgPrice) || avgPrice <= 0) {
            skipped.push({ row: i + 1, symbol: cleanSym || 'UNKNOWN', reason: 'Invalid symbol, qty, or avgPrice' });
            continue;
          }
          holdings.push({ symbol: cleanSym, qty, avgPrice: Number(avgPrice.toFixed(2)) });
        }
        if (holdings.length === 0) {
          throw new Error('No valid holdings provided.');
        }
      } else {
        throw new Error('Provide either a CSV string (`csv`) or an array of `holdings`.');
      }

      if (dryRun) {
        return res.json({
          success: true,
          dryRun: true,
          data: { holdings, skipped }
        });
      }

      const session = await getUserSessionData(req.user.id);
      if (!session) {
        return res.status(404).json({ success: false, message: 'User session not found.' });
      }

      if (!Array.isArray(session.portfolio)) {
        session.portfolio = [];
      }

      let importedCount = 0;
      for (const item of holdings) {
        const stockInfo = stocksDatabase.find((s) => s.symbol === item.symbol);
        const existing = session.portfolio.find((p) => p.symbol === item.symbol);
        if (existing) {
          const prevQty = Number(existing.qty) || 0;
          const prevAvg = Number(existing.avgPrice) || 0;
          const newQty = prevQty + item.qty;
          existing.avgPrice = Number((((prevQty * prevAvg) + (item.qty * item.avgPrice)) / newQty).toFixed(2));
          existing.qty = newQty;
        } else {
          session.portfolio.push({
            symbol: item.symbol,
            companyName: stockInfo?.companyName || item.symbol,
            sector: stockInfo?.sector || 'Equity',
            qty: item.qty,
            avgPrice: item.avgPrice,
            importedAt: new Date().toISOString()
          });
        }
        importedCount += 1;
      }

      await logAuditEvent({
        userId: req.user.id,
        action: 'PORTFOLIO_CSV_IMPORT',
        entityType: 'PORTFOLIO',
        entityId: String(req.user.id),
        ipAddress: getClientIp(req),
        metadata: { importedCount, skippedCount: skipped.length }
      });

      res.json({
        success: true,
        message: `Imported ${importedCount} holding(s) into your portfolio.`,
        data: { importedCount, skipped, portfolioCount: session.portfolio.length }
      });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  return router;
}

module.exports = { parseHoldingsCsv, createPortfolioImportRouter };
