// Automated Paper-Trading Bot, Trailing Stop-Loss & Strategy Leaderboard
// STRICTLY SANDBOX / VIRTUAL FUNDS ONLY — never executes real-money broker orders.

const crypto = require('crypto');
const db = require('../config/db');
const logger = require('../utils/logger');
const {
  VALID_STRATEGIES,
  generateDeterministicCandles,
  runBacktest
} = require('./backtestEngine');

const DISCLAIMER =
  'Sandbox paper-trading simulation only. Virtual funds have no real value, and no strategy guarantees profit.';

const MAX_BOTS_PER_USER = 5;
const USER_BOTS = new Map(); // userKey -> Map<botId, bot>
const HYDRATED_USERS = new Set();

async function persistPaperBotDb(userKey, bot, { pool = db } = {}) {
  if (!pool || pool.isDisabled || !bot) return false;
  try {
    await pool.query(
      `INSERT INTO paper_trading_bots
        (id, user_key, symbol, strategy, status, capital_per_trade, stop_loss_pct, target_pct, trailing_stop_pct,
         max_daily_loss, realized_pnl, daily_pnl, trades_count, winning_trades, step_index, last_price, position_json, logs_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         realized_pnl = VALUES(realized_pnl),
         daily_pnl = VALUES(daily_pnl),
         trades_count = VALUES(trades_count),
         winning_trades = VALUES(winning_trades),
         step_index = VALUES(step_index),
         last_price = VALUES(last_price),
         position_json = VALUES(position_json),
         logs_json = VALUES(logs_json)`,
      [
        bot.id,
        String(userKey || 'guest'),
        bot.symbol,
        bot.strategy,
        bot.status,
        bot.capitalPerTrade,
        bot.stopLossPct,
        bot.targetPct,
        bot.trailingStopPct,
        bot.maxDailyLoss,
        bot.realizedPnl,
        bot.dailyPnl,
        bot.tradesCount,
        bot.winningTrades,
        bot.stepIndex,
        bot.lastPrice,
        bot.position ? JSON.stringify(bot.position) : null,
        JSON.stringify(bot.logs || [])
      ]
    );
    return true;
  } catch (err) {
    logger.debug('Paper bot DB persist skipped', { reason: err.message });
    return false;
  }
}

async function deletePaperBotDb(userKey, botId, { pool = db } = {}) {
  if (!pool || pool.isDisabled) return false;
  try {
    await pool.query('DELETE FROM paper_trading_bots WHERE id = ? AND user_key = ?', [
      botId,
      String(userKey || 'guest')
    ]);
    return true;
  } catch (err) {
    logger.debug('Paper bot DB delete skipped', { reason: err.message });
    return false;
  }
}

async function hydratePaperBotsFromDb(userKey = 'guest', { pool = db } = {}) {
  const key = String(userKey || 'guest');
  if (!pool || pool.isDisabled || HYDRATED_USERS.has(key)) return listPaperBots(key);
  try {
    const [rows] = await pool.query(
      'SELECT * FROM paper_trading_bots WHERE user_key = ? ORDER BY created_at DESC LIMIT ?',
      [key, MAX_BOTS_PER_USER]
    );
    const map = getUserBotMap(key);
    for (const r of rows || []) {
      let position = null;
      let logs = [];
      try {
        position = r.position_json
          ? (typeof r.position_json === 'string' ? JSON.parse(r.position_json) : r.position_json)
          : null;
      } catch { position = null; }
      try {
        logs = r.logs_json
          ? (typeof r.logs_json === 'string' ? JSON.parse(r.logs_json) : r.logs_json)
          : [];
      } catch { logs = []; }
      map.set(r.id, {
        id: r.id,
        mode: 'SANDBOX_PAPER_ONLY',
        symbol: r.symbol,
        strategy: r.strategy,
        status: r.status,
        capitalPerTrade: Number(r.capital_per_trade),
        stopLossPct: Number(r.stop_loss_pct),
        targetPct: Number(r.target_pct),
        trailingStopPct: Number(r.trailing_stop_pct),
        maxDailyLoss: Number(r.max_daily_loss),
        realizedPnl: Number(r.realized_pnl),
        dailyPnl: Number(r.daily_pnl),
        tradesCount: Number(r.trades_count),
        winningTrades: Number(r.winning_trades),
        stepIndex: Number(r.step_index),
        lastPrice: Number(r.last_price),
        position,
        logs: Array.isArray(logs) ? logs : [],
        createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString()
      });
    }
    HYDRATED_USERS.add(key);
  } catch (err) {
    logger.debug('Paper bot DB hydration skipped', { reason: err.message });
  }
  return listPaperBots(key);
}

function normalizeSymbol(sym) {
  return String(sym || 'RELIANCE').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim() || 'RELIANCE';
}

function getUserBotMap(userKey = 'guest') {
  const key = String(userKey || 'guest');
  if (!USER_BOTS.has(key)) {
    USER_BOTS.set(key, new Map());
  }
  return USER_BOTS.get(key);
}

/**
 * Pure trailing stop-loss updater for long paper positions.
 * Moves the stop price upward when currentPrice creates a new high; never lowers it.
 */
function updateTrailingStop({
  entryPrice,
  peakPrice,
  currentPrice,
  stopLossPct = 2,
  trailingStopPct = 1.5,
  currentStopPrice = null
} = {}) {
  const entry = Math.max(0.01, Number(entryPrice) || 0);
  const curr = Math.max(0.01, Number(currentPrice) || entry);
  const newPeak = Math.max(Number(peakPrice) || entry, entry, curr);

  const initialStop = entry * (1 - Math.max(0.25, Number(stopLossPct) || 2) / 100);
  const trailedStop = newPeak * (1 - Math.max(0.25, Number(trailingStopPct) || 1.5) / 100);
  const baseStop = currentStopPrice !== null ? Number(currentStopPrice) : initialStop;

  const stopPrice = Number(Math.max(baseStop, initialStop, trailedStop).toFixed(2));
  return {
    peakPrice: Number(newPeak.toFixed(2)),
    stopPrice,
    trailingActive: trailedStop > initialStop
  };
}

const STRATEGY_LIST = Array.isArray(VALID_STRATEGIES) ? VALID_STRATEGIES : Array.from(VALID_STRATEGIES);

function createPaperBot({ userKey = 'guest', config = {}, stocksDatabase = [] } = {}) {
  const map = getUserBotMap(userKey);
  if (map.size >= MAX_BOTS_PER_USER) {
    throw new Error(`Maximum ${MAX_BOTS_PER_USER} paper bots allowed per account.`);
  }

  const symbol = normalizeSymbol(config.symbol);
  const strategy = String(config.strategy || 'RSI_MEAN_REVERSION').toUpperCase().trim();
  if (!STRATEGY_LIST.includes(strategy)) {
    throw new Error(`Unsupported strategy. Choose one of: ${STRATEGY_LIST.join(', ')}`);
  }

  const capitalPerTrade = Math.min(500000, Math.max(5000, Number(config.capitalPerTrade) || 25000));
  const stopLossPct = Math.min(20, Math.max(0.5, Number(config.stopLossPct) || 2));
  const targetPct = Math.min(50, Math.max(1, Number(config.targetPct) || 5));
  const trailingStopPct = Math.min(15, Math.max(0.5, Number(config.trailingStopPct) || 1.5));
  const maxDailyLoss = Math.min(100000, Math.max(500, Number(config.maxDailyLoss) || 2500));

  const stock = stocksDatabase.find((s) => normalizeSymbol(s.symbol) === symbol);
  const seedPrice = Number(config.seedPrice || stock?.price || 1250);

  const bot = {
    id: `bot_${crypto.randomBytes(4).toString('hex')}`,
    mode: 'SANDBOX_PAPER_ONLY',
    symbol,
    strategy,
    status: 'ACTIVE', // ACTIVE | PAUSED | KILLED_DAILY_LOSS
    capitalPerTrade,
    stopLossPct,
    targetPct,
    trailingStopPct,
    maxDailyLoss,
    realizedPnl: 0,
    dailyPnl: 0,
    tradesCount: 0,
    winningTrades: 0,
    stepIndex: 0,
    lastPrice: Number(seedPrice.toFixed(2)),
    position: null, // { qty, entryPrice, peakPrice, stopPrice, targetPrice, trailingActive, enteredAt }
    logs: [
      {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'BOT_CREATED',
        price: Number(seedPrice.toFixed(2)),
        pnl: 0,
        charges: 0,
        reason: `Initialized ${strategy} paper bot on ${symbol} (SL ${stopLossPct}%, Target ${targetPct}%, Trailing ${trailingStopPct}%, Kill Switch -₹${maxDailyLoss}).`
      }
    ],
    createdAt: new Date().toISOString()
  };

  map.set(bot.id, bot);
  return bot;
}

function listPaperBots(userKey = 'guest') {
  return Array.from(getUserBotMap(userKey).values());
}

function stopPaperBot(userKey = 'guest', botId) {
  const bot = getUserBotMap(userKey).get(botId);
  if (!bot) return null;
  bot.status = 'PAUSED';
  bot.logs.unshift({
    id: `log_${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: 'BOT_PAUSED',
    price: bot.lastPrice,
    pnl: 0,
    charges: 0,
    reason: 'Paused manually by user.'
  });
  bot.logs = bot.logs.slice(0, 40);
  return bot;
}

function resumePaperBot(userKey = 'guest', botId, { resetKillSwitch = false } = {}) {
  const bot = getUserBotMap(userKey).get(botId);
  if (!bot) return null;
  if (bot.status === 'KILLED_DAILY_LOSS' && !resetKillSwitch) {
    throw new Error('Bot was auto-paused by the daily max-loss kill switch. Confirm reset to resume.');
  }
  if (bot.status === 'KILLED_DAILY_LOSS' && resetKillSwitch) {
    bot.dailyPnl = 0;
  }
  bot.status = 'ACTIVE';
  bot.logs.unshift({
    id: `log_${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: 'BOT_RESUMED',
    price: bot.lastPrice,
    pnl: 0,
    charges: 0,
    reason: resetKillSwitch
      ? 'Resumed by user with daily loss counter reset.'
      : 'Resumed manually by user.'
  });
  bot.logs = bot.logs.slice(0, 40);
  return bot;
}

function deletePaperBot(userKey = 'guest', botId) {
  return getUserBotMap(userKey).delete(botId);
}

/**
 * Simulates one evaluation tick for a paper bot, handling:
 * - Entry signal when flat
 * - Trailing stop-loss updates when long
 * - Target / Stop-Loss / Trailing Stop exit
 * - Daily max-loss kill switch
 */
function stepPaperBot({ bot, simulatedPrice = null, calculateTradeCharges = null } = {}) {
  if (!bot) throw new Error('Bot not found.');
  if (bot.status !== 'ACTIVE') {
    return { bot, event: 'NO_ACTION', message: `Bot is ${bot.status}.` };
  }

  bot.stepIndex += 1;
  // Deterministic realistic wave step if caller doesn't pass live/custom price
  const nextPrice = simulatedPrice !== null && Number(simulatedPrice) > 0
    ? Number(simulatedPrice)
    : Number(
        Math.max(
          10,
          bot.lastPrice * (1 + Math.sin(bot.stepIndex * 0.85) * 0.018 + Math.cos(bot.stepIndex * 0.4) * 0.008)
        ).toFixed(2)
      );
  bot.lastPrice = nextPrice;

  const computeCharges = (orderValue, side) => {
    if (typeof calculateTradeCharges === 'function') {
      const res = calculateTradeCharges(orderValue, side, 'CNC');
      return Number((res?.totalCharges ?? res?.total ?? 0).toFixed(2));
    }
    return Number((orderValue * 0.0012).toFixed(2));
  };

  let event = 'HOLD';
  let message = `Holding at ₹${nextPrice}`;

  if (!bot.position) {
    // Enter paper position on simulated signal (every active flat cycle opens cleanly for testing)
    const qty = Math.max(1, Math.floor(bot.capitalPerTrade / nextPrice));
    const orderValue = qty * nextPrice;
    const charges = computeCharges(orderValue, 'BUY');
    const stopPrice = Number((nextPrice * (1 - bot.stopLossPct / 100)).toFixed(2));
    const targetPrice = Number((nextPrice * (1 + bot.targetPct / 100)).toFixed(2));

    bot.position = {
      qty,
      entryPrice: nextPrice,
      peakPrice: nextPrice,
      stopPrice,
      targetPrice,
      trailingActive: false,
      enteredAt: new Date().toISOString()
    };
    event = 'ENTRY';
    message = `Paper BUY ${qty} ${bot.symbol} @ ₹${nextPrice} (${bot.strategy} signal).`;
    bot.logs.unshift({
      id: `log_${Date.now()}_${bot.stepIndex}`,
      timestamp: new Date().toISOString(),
      action: 'PAPER_BUY',
      price: nextPrice,
      qty,
      pnl: 0,
      charges,
      reason: `${bot.strategy} entry signal | SL ₹${stopPrice} | Target ₹${targetPrice}`
    });
  } else {
    // Update trailing stop-loss first
    const trail = updateTrailingStop({
      entryPrice: bot.position.entryPrice,
      peakPrice: bot.position.peakPrice,
      currentPrice: nextPrice,
      stopLossPct: bot.stopLossPct,
      trailingStopPct: bot.trailingStopPct,
      currentStopPrice: bot.position.stopPrice
    });
    bot.position.peakPrice = trail.peakPrice;
    bot.position.stopPrice = trail.stopPrice;
    bot.position.trailingActive = trail.trailingActive;

    let exitReason = null;
    if (nextPrice >= bot.position.targetPrice) {
      exitReason = `Target hit (+${bot.targetPct}%)`;
    } else if (nextPrice <= bot.position.stopPrice) {
      exitReason = bot.position.trailingActive
        ? `Trailing Stop-Loss hit (peak ₹${bot.position.peakPrice})`
        : `Stop-Loss hit (-${bot.stopLossPct}%)`;
    }

    if (exitReason) {
      const { qty, entryPrice } = bot.position;
      const charges = computeCharges(qty * nextPrice, 'SELL');
      const grossPnl = (nextPrice - entryPrice) * qty;
      const netPnl = Number((grossPnl - charges).toFixed(2));

      bot.realizedPnl = Number((bot.realizedPnl + netPnl).toFixed(2));
      bot.dailyPnl = Number((bot.dailyPnl + netPnl).toFixed(2));
      bot.tradesCount += 1;
      if (netPnl > 0) bot.winningTrades += 1;
      bot.position = null;

      event = 'EXIT';
      message = `Paper SELL ${qty} ${bot.symbol} @ ₹${nextPrice} | Net P&L ₹${netPnl}`;
      bot.logs.unshift({
        id: `log_${Date.now()}_${bot.stepIndex}`,
        timestamp: new Date().toISOString(),
        action: 'PAPER_SELL',
        price: nextPrice,
        qty,
        pnl: netPnl,
        charges,
        reason: exitReason
      });

      // Enforce daily max-loss kill switch
      if (bot.dailyPnl <= -Math.abs(bot.maxDailyLoss)) {
        bot.status = 'KILLED_DAILY_LOSS';
        event = 'KILL_SWITCH';
        message = `Daily max-loss kill switch triggered (₹${bot.dailyPnl}). Bot auto-paused.`;
        bot.logs.unshift({
          id: `log_kill_${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'KILL_SWITCH',
          price: nextPrice,
          pnl: bot.dailyPnl,
          charges: 0,
          reason: `Auto-paused: daily loss exceeded limit of ₹${bot.maxDailyLoss}.`
        });
      }
    } else {
      event = 'TRAILING_UPDATED';
      message = `Position open @ ₹${nextPrice} | Peak ₹${trail.peakPrice} | Stop ₹${trail.stopPrice}`;
    }
  }

  bot.logs = bot.logs.slice(0, 40);
  return { bot, event, message };
}

function buildStrategyLeaderboard({
  symbol = 'RELIANCE',
  days = 180,
  initialCapital = 100000,
  stocksDatabase = []
} = {}) {
  const cleanSymbol = normalizeSymbol(symbol);
  const clampedDays = Math.min(365, Math.max(60, Number(days) || 180));
  const capital = Math.min(10000000, Math.max(10000, Number(initialCapital) || 100000));

  const stock = stocksDatabase.find((s) => normalizeSymbol(s.symbol) === cleanSymbol);
  const basePrice = Number(stock?.price || 1250);
  const candles = generateDeterministicCandles(basePrice, clampedDays);

  const strategies = STRATEGY_LIST.map((strategy) => {
    const res = runBacktest({ candles, strategy, initialCapital: capital });
    return {
      strategy,
      totalReturnPct: res.totalReturnPct,
      buyAndHoldReturnPct: res.buyAndHoldReturnPct,
      alphaPct: res.alphaPct,
      winRatePct: res.winRatePct,
      maxDrawdownPct: res.maxDrawdownPct,
      sharpeRatio: res.sharpeRatio,
      totalTrades: res.totalTrades,
      equityCurve: res.equityCurve || []
    };
  }).sort((a, b) => b.totalReturnPct - a.totalReturnPct);

  // Compute monthly returns heatmap from top strategy's equity curve
  const monthlyReturns = [];
  const curve = strategies[0]?.equityCurve || [];
  if (curve.length > 1) {
    const byMonth = new Map();
    for (const pt of curve) {
      const m = String(pt.date || '').slice(0, 7);
      const val = Number(pt.equity ?? pt.value ?? 0);
      if (!m || val <= 0) continue;
      if (!byMonth.has(m)) byMonth.set(m, { first: val, last: val });
      else byMonth.get(m).last = val;
    }
    for (const [month, { first, last }] of byMonth.entries()) {
      monthlyReturns.push({
        month,
        returnPct: Number((((last - first) / first) * 100).toFixed(2))
      });
    }
  }

  return {
    symbol: cleanSymbol,
    days: clampedDays,
    initialCapital: capital,
    strategies: strategies.map(({ equityCurve, ...rest }, idx) => ({
      rank: idx + 1,
      ...rest
    })),
    monthlyReturns,
    disclaimer: DISCLAIMER
  };
}

module.exports = {
  DISCLAIMER,
  updateTrailingStop,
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
};
