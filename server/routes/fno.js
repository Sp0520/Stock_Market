const express = require('express');
const { authenticateToken } = require('../middleware/authMiddleware');

function createFnoRouter({
  getUserSessionData,
  fetchYahooPrice,
  allStocksMap,
  fnoUnderlyings,
  buildOptionChain,
  calculateFnoCharges,
  getFallbackSpotPrice,
  persistFnoPositionDb
}) {
  const router = express.Router();

  router.get('/fno/underlyings', async (req, res) => {
    const enriched = await Promise.all(
      fnoUnderlyings.map(async (u) => {
        const live = await fetchYahooPrice(u.symbol);
        const fallbackSpot = getFallbackSpotPrice(u.symbol);
        return {
          ...u,
          spotPrice: live ? live.price : fallbackSpot,
          change: live ? live.change : 0,
          changePercent: live ? live.changePercent : 0
        };
      })
    );
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.json({ success: true, data: enriched });
  });

  router.get('/fno/chain', async (req, res) => {
    const symbol = decodeURIComponent(req.query.symbol || 'NIFTY 50').toUpperCase().trim();
    const expiry = req.query.expiry || '';
    const underlyingMeta = allStocksMap.get(symbol) || (!symbol.includes('.') ? allStocksMap.get(`${symbol}.BO`) : null);
    const live = await fetchYahooPrice(symbol);
    const spotPrice = live ? live.price : getFallbackSpotPrice(symbol);
    const data = buildOptionChain({ symbol, spotPrice, expiryLabel: expiry, underlyingMeta });
    res.json({ success: true, data });
  });

  router.post('/fno/estimate', (req, res) => {
    const { instrumentType = 'OPT', side = 'BUY', lots = 1, lotSize = 75, price = 100 } = req.body;
    const charges = calculateFnoCharges({ instrumentType, side, lots, lotSize, price });
    res.json({ success: true, data: charges });
  });

  router.get('/fno/positions', authenticateToken, async (req, res) => {
    const user = getUserSessionData(req.user.id);
    const positions = user.fnoPositions || [];

    // Re-price open F&O positions against live spot / option chain
    const spotCache = {};
    const chainCache = {};
    const updatedPositions = [];

    for (const pos of positions) {
      if (!spotCache[pos.underlying]) {
        const live = await fetchYahooPrice(pos.underlying);
        spotCache[pos.underlying] = live ? live.price : getFallbackSpotPrice(pos.underlying);
      }
      const spot = spotCache[pos.underlying];
      const cacheKey = `${pos.underlying}_${pos.expiry}`;
      if (!chainCache[cacheKey]) {
        const meta = allStocksMap.get(pos.underlying) || (!pos.underlying.includes('.') ? allStocksMap.get(`${pos.underlying}.BO`) : null);
        chainCache[cacheKey] = buildOptionChain({ symbol: pos.underlying, spotPrice: spot, expiryLabel: pos.expiry, underlyingMeta: meta });
      }
      const chainData = chainCache[cacheKey];
      let currentLtp = pos.avgPrice;

      if (pos.instrumentType === 'FUT') {
        const fut = chainData.futures.find(f => f.expiry === pos.expiry) || chainData.futures[0];
        if (fut) currentLtp = fut.price;
      } else {
        const row = chainData.chain.find(r => r.strike === pos.strike);
        if (row) {
          currentLtp = pos.optionType === 'CE' ? row.ce.ltp : row.pe.ltp;
        }
      }

      const qty = pos.lots * pos.lotSize;
      const pnl = pos.side === 'BUY'
        ? (currentLtp - pos.avgPrice) * qty
        : (pos.avgPrice - currentLtp) * qty;

      updatedPositions.push({
        ...pos,
        currentLtp: parseFloat(currentLtp.toFixed(2)),
        pnl: parseFloat(pnl.toFixed(2))
      });
    }

    res.json({
      success: true,
      availableBalance: user.availableBalance,
      positions: updatedPositions,
      orders: user.fnoOrders || []
    });
  });

  router.post('/fno/order', authenticateToken, async (req, res) => {
    const userId = req.user.id;
    const user = getUserSessionData(userId);
    const {
      underlying,
      instrumentType = 'OPT', // OPT or FUT
      optionType = 'CE',      // CE or PE (when OPT)
      strike = 0,
      expiry,
      side = 'BUY',           // BUY or SELL
      lots = 1,
      lotSize = 75,
      price
    } = req.body;

    if (!underlying || !expiry || !lots || !price) {
      return res.status(400).json({ success: false, message: 'Missing required F&O contract details' });
    }

    const normSide = String(side || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const numLots = Math.max(1, parseInt(lots, 10));
    const numLotSize = Math.max(1, parseInt(lotSize, 10));
    const execPrice = Math.max(0.05, parseFloat(price));
    const upperUnderlying = String(underlying).toUpperCase().trim();
    const numStrike = instrumentType === 'FUT' ? 0 : parseFloat(strike);

    const contractKey = instrumentType === 'FUT'
      ? `${upperUnderlying}|FUT|${expiry}`
      : `${upperUnderlying}|${optionType}|${numStrike}|${expiry}`;

    const contractLabel = instrumentType === 'FUT'
      ? `${upperUnderlying} FUT (${expiry})`
      : `${upperUnderlying} ${numStrike} ${optionType} (${expiry})`;

    const charges = calculateFnoCharges({
      instrumentType,
      side: normSide,
      lots: numLots,
      lotSize: numLotSize,
      price: execPrice
    });

    if (!user.fnoPositions) user.fnoPositions = [];
    if (!user.fnoOrders) user.fnoOrders = [];

    // Check if user already holds an open position in the exact opposite side (square-off / partial close)
    const oppositeSide = normSide === 'BUY' ? 'SELL' : 'BUY';
    const oppIndex = user.fnoPositions.findIndex(p => p.contractKey === contractKey && p.side === oppositeSide);

    if (oppIndex >= 0) {
      const existing = user.fnoPositions[oppIndex];
      const closeLots = Math.min(existing.lots, numLots);
      const closedQty = closeLots * numLotSize;
      const realizedPnl = existing.side === 'BUY'
        ? (execPrice - existing.avgPrice) * closedQty
        : (existing.avgPrice - execPrice) * closedQty;

      const releasedMargin = (existing.marginBlocked / existing.lots) * closeLots;
      const netCredit = releasedMargin + realizedPnl - charges.totalCharges;

      user.availableBalance = parseFloat((user.availableBalance + netCredit).toFixed(2));
      existing.lots -= closeLots;
      existing.marginBlocked = parseFloat(Math.max(0, existing.marginBlocked - releasedMargin).toFixed(2));

      const isClosed = existing.lots <= 0;
      if (isClosed) {
        user.fnoPositions.splice(oppIndex, 1);
      }

      const orderRecord = {
        id: `FNO_${Date.now()}`,
        time: new Date().toISOString(),
        contractLabel,
        underlying: upperUnderlying,
        instrumentType,
        optionType: instrumentType === 'OPT' ? optionType : 'FUT',
        strike: numStrike,
        expiry,
        side: normSide,
        lots: closeLots,
        lotSize: numLotSize,
        qty: closedQty,
        price: execPrice,
        charges: charges.totalCharges,
        realizedPnl: parseFloat(realizedPnl.toFixed(2)),
        status: 'EXECUTED'
      };
      user.fnoOrders.unshift(orderRecord);
      persistFnoPositionDb(userId, {
        symbol: upperUnderlying,
        instrumentType: orderRecord.optionType === 'FUT' ? 'FUT' : (orderRecord.optionType || 'CE'),
        strike: numStrike,
        expiry,
        side: existing.side,
        lots: Math.max(0, existing.lots),
        lotSize: numLotSize,
        avgPrice: existing.avgPrice,
        marginBlocked: existing.marginBlocked,
        status: isClosed ? 'CLOSED' : 'OPEN'
      }).catch(() => {});

      user.transactions.unshift({
        id: `TXN_FNO_${Date.now()}`,
        payment_id: orderRecord.id,
        payment_date: new Date().toISOString(),
        description: `F&O Square-Off (${normSide}) ${closeLots} Lot ${contractLabel} | P&L: ₹${realizedPnl.toFixed(2)}`,
        debit: netCredit < 0 ? Math.abs(netCredit) : 0,
        credit: netCredit >= 0 ? netCredit : 0,
        status: 'COMPLETED'
      });

      return res.json({
        success: true,
        message: `Squared off ${closeLots} lot(s) of ${contractLabel}. Realized P&L: ₹${realizedPnl.toFixed(2)}`,
        updatedBalance: user.availableBalance,
        order: orderRecord
      });
    }

    // Opening or adding to a position
    if (user.availableBalance < charges.estimatedTotal) {
      return res.status(400).json({
        success: false,
        message: `Insufficient margin/cash! Required ₹${charges.estimatedTotal.toLocaleString('en-IN')}, available ₹${user.availableBalance.toLocaleString('en-IN')}.`
      });
    }

    user.availableBalance = parseFloat((user.availableBalance - charges.estimatedTotal).toFixed(2));

    const existingSame = user.fnoPositions.find(p => p.contractKey === contractKey && p.side === normSide);
    if (existingSame) {
      const oldQty = existingSame.lots * existingSame.lotSize;
      const addQty = numLots * numLotSize;
      existingSame.avgPrice = parseFloat((((existingSame.avgPrice * oldQty) + (execPrice * addQty)) / (oldQty + addQty)).toFixed(2));
      existingSame.lots += numLots;
      existingSame.marginBlocked = parseFloat((existingSame.marginBlocked + charges.marginRequired).toFixed(2));
    } else {
      user.fnoPositions.push({
        id: `POS_${Date.now()}`,
        contractKey,
        contractLabel,
        underlying: upperUnderlying,
        instrumentType,
        optionType: instrumentType === 'OPT' ? optionType : 'FUT',
        strike: numStrike,
        expiry,
        side: normSide,
        lots: numLots,
        lotSize: numLotSize,
        avgPrice: execPrice,
        marginBlocked: charges.marginRequired,
        openedAt: new Date().toISOString()
      });
    }

    const orderRecord = {
      id: `FNO_${Date.now()}`,
      time: new Date().toISOString(),
      contractLabel,
      underlying: upperUnderlying,
      instrumentType,
      optionType: instrumentType === 'OPT' ? optionType : 'FUT',
      strike: numStrike,
      expiry,
      side: normSide,
      lots: numLots,
      lotSize: numLotSize,
      qty: charges.qty,
      price: execPrice,
      charges: charges.totalCharges,
      status: 'EXECUTED'
    };
    user.fnoOrders.unshift(orderRecord);
    persistFnoPositionDb(userId, {
      symbol: upperUnderlying,
      instrumentType: orderRecord.optionType === 'FUT' ? 'FUT' : (orderRecord.optionType || 'CE'),
      strike: numStrike,
      expiry,
      side: normSide,
      lots: existingSame ? existingSame.lots : numLots,
      lotSize: numLotSize,
      avgPrice: existingSame ? existingSame.avgPrice : execPrice,
      marginBlocked: existingSame ? existingSame.marginBlocked : charges.marginRequired,
      status: 'OPEN'
    }).catch(() => {});

    user.transactions.unshift({
      id: `TXN_FNO_${Date.now()}`,
      payment_id: orderRecord.id,
      payment_date: new Date().toISOString(),
      description: `F&O ${normSide} ${numLots} Lot (${charges.qty} Qty) ${contractLabel}`,
      debit: charges.estimatedTotal,
      credit: 0,
      status: 'COMPLETED'
    });

    res.json({
      success: true,
      message: `F&O Order Executed: ${normSide} ${numLots} Lot (${charges.qty} Qty) of ${contractLabel} @ ₹${execPrice}`,
      updatedBalance: user.availableBalance,
      order: orderRecord
    });
  });

  return router;
}

module.exports = createFnoRouter;
