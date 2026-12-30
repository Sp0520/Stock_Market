import { useState, useEffect, useCallback } from 'react';
import {
  Bot,
  Play,
  Square,
  Trash2,
  Trophy,
  ShieldAlert,
  StepForward,
  RefreshCw
} from 'lucide-react';
import {
  fetchPaperBots,
  startPaperBot,
  stepPaperBot,
  stopPaperBot,
  resumePaperBot,
  deletePaperBot,
  fetchStrategyLeaderboard
} from '../../services/api.js';

function BotPnlSparkline({ logs = [] }) {
  const sells = [...logs]
    .filter((l) => l.action === 'PAPER_SELL' && Number.isFinite(Number(l.pnl)))
    .reverse();
  if (sells.length === 0) return null;

  let cumulative = 0;
  const points = [0, ...sells.map((s) => {
    cumulative += Number(s.pnl || 0);
    return cumulative;
  })];
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 0);
  const range = max - min || 1;
  const width = 120;
  const height = 28;
  const coords = points.map((p, idx) => {
    const x = (idx / Math.max(1, points.length - 1)) * width;
    const y = height - 2 - ((p - min) / range) * (height - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const finalVal = points[points.length - 1];
  const stroke = finalVal >= 0 ? '#34d399' : '#fb7185';

  return (
    <svg width={width} height={height} className="shrink-0 overflow-visible" aria-label="Bot cumulative PnL curve">
      <line x1="0" y1={(height - 2 - ((0 - min) / range) * (height - 4)).toFixed(1)} x2={width} y2={(height - 2 - ((0 - min) / range) * (height - 4)).toFixed(1)} stroke="rgba(148,163,184,0.25)" strokeDasharray="2 2" />
      <polyline fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={coords} />
    </svg>
  );
}

const STRATEGIES = [
  { id: 'RSI_MEAN_REVERSION', label: 'RSI Mean Reversion' },
  { id: 'SMA_CROSS', label: 'SMA Crossover' },
  { id: 'EMA_CROSS', label: 'EMA Crossover' },
  { id: 'MACD_SIGNAL', label: 'MACD Signal' }
];

export function PaperBotPanel() {
  const [bots, setBots] = useState([]);
  const [form, setForm] = useState({
    symbol: 'RELIANCE',
    strategy: 'RSI_MEAN_REVERSION',
    capitalPerTrade: '25000',
    stopLossPct: '2',
    targetPct: '5',
    trailingStopPct: '1.5',
    maxDailyLoss: '2500'
  });
  const [busyId, setBusyId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);
  const [lastPriceSource, setLastPriceSource] = useState({});

  // Leaderboard state
  const [lbSymbol, setLbSymbol] = useState('RELIANCE');
  const [leaderboard, setLeaderboard] = useState(null);
  const [lbLoading, setLbLoading] = useState(false);

  const loadBots = useCallback(async () => {
    try {
      const res = await fetchPaperBots();
      setBots(Array.isArray(res.data) ? res.data : []);
    } catch {
      // silent initial load
    }
  }, []);

  const loadLeaderboard = useCallback(async (sym = 'RELIANCE') => {
    setLbLoading(true);
    try {
      const res = await fetchStrategyLeaderboard({ symbol: sym, days: 180, capital: 100000 });
      setLeaderboard(res.data || res);
    } catch (err) {
      setError(err.message || 'Unable to load strategy leaderboard.');
    } finally {
      setLbLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBots();
    loadLeaderboard('RELIANCE');
  }, [loadBots, loadLeaderboard]);

  const handleStart = async (e) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await startPaperBot({
        symbol: form.symbol,
        strategy: form.strategy,
        capitalPerTrade: Number(form.capitalPerTrade),
        stopLossPct: Number(form.stopLossPct),
        targetPct: Number(form.targetPct),
        trailingStopPct: Number(form.trailingStopPct),
        maxDailyLoss: Number(form.maxDailyLoss)
      });
      await loadBots();
    } catch (err) {
      setError(err.message || 'Unable to start paper bot.');
    } finally {
      setCreating(false);
    }
  };

  const handleStep = async (id) => {
    setError(null);
    setBusyId(id);
    try {
      const res = await stepPaperBot(id);
      if (res?.priceSource) {
        setLastPriceSource((prev) => ({ ...prev, [id]: res.priceSource }));
      }
      await loadBots();
    } catch (err) {
      setError(err.message || 'Simulation step failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStop = async (id) => {
    setBusyId(id);
    try {
      await stopPaperBot(id);
      await loadBots();
    } finally {
      setBusyId(null);
    }
  };

  const handleResume = async (id, resetKillSwitch = false) => {
    setError(null);
    setBusyId(id);
    try {
      await resumePaperBot(id, { resetKillSwitch });
      await loadBots();
    } catch (err) {
      setError(err.message || 'Unable to resume bot.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    setBusyId(id);
    try {
      await deletePaperBot(id);
      await loadBots();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Paper Auto-Bot Builder & Active Bots */}
      <div className="glass-card p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Bot className="w-4 h-4 text-cyan-400" />
              Automated Paper-Trading Bot (Sandbox)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Rule-based virtual orders with Trailing Stop-Loss, Daily Max-Loss Kill Switch, and trade decision logging.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-semibold shrink-0">
            <ShieldAlert className="w-3 h-3" />
            Virtual Funds Only · No Guaranteed Profit
          </span>
        </div>

        {error && (
          <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
            {error}
          </div>
        )}

        <form onSubmit={handleStart} className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2.5 items-end text-xs">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Symbol</span>
            <input
              value={form.symbol}
              onChange={(e) => setForm((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <label className="space-y-1 col-span-2 sm:col-span-2">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Strategy</span>
            <select
              value={form.strategy}
              onChange={(e) => setForm((p) => ({ ...p, strategy: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white"
            >
              {STRATEGIES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">₹ / Trade</span>
            <input
              type="number"
              min="5000"
              value={form.capitalPerTrade}
              onChange={(e) => setForm((p) => ({ ...p, capitalPerTrade: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">SL %</span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={form.stopLossPct}
              onChange={(e) => setForm((p) => ({ ...p, stopLossPct: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Target %</span>
            <input
              type="number"
              step="0.5"
              min="1"
              value={form.targetPct}
              onChange={(e) => setForm((p) => ({ ...p, targetPct: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Trail SL %</span>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={form.trailingStopPct}
              onChange={(e) => setForm((p) => ({ ...p, trailingStopPct: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-400 uppercase font-semibold">Kill ₹</span>
            <input
              type="number"
              min="500"
              step="500"
              value={form.maxDailyLoss}
              onChange={(e) => setForm((p) => ({ ...p, maxDailyLoss: e.target.value }))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
            />
          </label>
          <button
            type="submit"
            disabled={creating}
            className="px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            {creating ? 'Starting...' : 'Launch Bot'}
          </button>
        </form>

        {bots.length === 0 ? (
          <p className="text-xs text-slate-400 bg-slate-950/50 border border-white/5 rounded-xl py-6 text-center">
            No active sandbox bots yet. Launch one above and click <strong>Simulate Tick</strong> to watch trailing stop-loss, entries, exits, and daily kill-switch logging in action.
          </p>
        ) : (
          <div className="space-y-3">
            {bots.map((bot) => (
              <div key={bot.id} className="bg-slate-950/60 border border-white/5 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-black text-white font-mono">{bot.symbol}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-semibold">
                      {bot.strategy}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                      bot.status === 'ACTIVE'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : bot.status === 'KILLED_DAILY_LOSS'
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-slate-700/50 text-slate-300'
                    }`}>
                      {bot.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <BotPnlSparkline logs={bot.logs} />
                    {lastPriceSource[bot.id] && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {lastPriceSource[bot.id] === 'LIVE_QUOTE' ? 'LIVE' : 'SIM'}
                      </span>
                    )}
                    <span className={`text-xs font-mono font-bold ${bot.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      P&amp;L: ₹{Number(bot.realizedPnl || 0).toLocaleString('en-IN')}
                    </span>
                    {bot.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleStep(bot.id)}
                        disabled={busyId === bot.id}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60"
                      >
                        <StepForward className="w-3 h-3" />
                        Simulate Tick
                      </button>
                    )}
                    {bot.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleStop(bot.id)}
                        disabled={busyId === bot.id}
                        aria-label="Pause bot"
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300"
                      >
                        <Square className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {bot.status === 'PAUSED' && (
                      <button
                        type="button"
                        onClick={() => handleResume(bot.id, false)}
                        disabled={busyId === bot.id}
                        aria-label="Resume bot"
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        Resume
                      </button>
                    )}
                    {bot.status === 'KILLED_DAILY_LOSS' && (
                      <button
                        type="button"
                        onClick={() => handleResume(bot.id, true)}
                        disabled={busyId === bot.id}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[11px] font-bold"
                      >
                        Reset &amp; Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(bot.id)}
                      disabled={busyId === bot.id}
                      aria-label="Delete bot"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10px] font-mono">
                  <div className="p-2 rounded-lg bg-slate-900/70 border border-white/5">
                    <span className="text-slate-400 block font-sans">Last Price</span>
                    <span className="text-white font-bold">₹{bot.lastPrice}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/70 border border-white/5">
                    <span className="text-slate-400 block font-sans">Open Position</span>
                    <span className="text-cyan-300 font-bold">
                      {bot.position ? `${bot.position.qty} @ ₹${bot.position.entryPrice}` : 'Flat'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/70 border border-white/5">
                    <span className="text-slate-400 block font-sans">Trailing SL</span>
                    <span className="text-amber-300 font-bold">
                      {bot.position ? `₹${bot.position.stopPrice}` : '—'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/70 border border-white/5">
                    <span className="text-slate-400 block font-sans">Kill Switch</span>
                    <span className="text-rose-300 font-bold">-₹{bot.maxDailyLoss}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900/70 border border-white/5">
                    <span className="text-slate-400 block font-sans">Trades / Wins</span>
                    <span className="text-white font-bold">{bot.tradesCount} / {bot.winningTrades}</span>
                  </div>
                </div>

                {/* Decision Log */}
                <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                  {(bot.logs || []).slice(0, 6).map((log) => (
                    <div key={log.id} className="flex items-center justify-between gap-2 text-[10px] bg-slate-900/50 px-2.5 py-1.5 rounded border border-white/5">
                      <div className="truncate">
                        <span className="font-mono font-bold text-cyan-300 mr-1.5">[{log.action}]</span>
                        <span className="text-slate-300">{log.reason}</span>
                      </div>
                      <span className="font-mono text-slate-400 shrink-0">
                        {log.pnl !== 0 ? `₹${log.pnl}` : `₹${log.price}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Strategy Leaderboard & Monthly Returns Heatmap */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              Strategy Leaderboard &amp; Monthly Returns
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Compares all 4 strategies against Buy &amp; Hold over 180 days (historical simulation).
            </p>
          </div>
          <div className="flex gap-2">
            <input
              value={lbSymbol}
              onChange={(e) => setLbSymbol(e.target.value.toUpperCase())}
              className="w-28 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white font-mono"
            />
            <button
              type="button"
              onClick={() => loadLeaderboard(lbSymbol)}
              disabled={lbLoading}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rank
            </button>
          </div>
        </div>

        {leaderboard && (
          <>
            {/* Visual Strategy Return Comparison Bars */}
            {(leaderboard.strategies || []).length > 0 && (() => {
              const rows = leaderboard.strategies;
              const maxAbs = Math.max(
                1,
                ...rows.map((r) => Math.abs(Number(r.totalReturnPct || 0))),
                Math.abs(Number(rows[0]?.buyAndHoldReturnPct || 0))
              );
              return (
                <div className="space-y-2 pb-3 border-b border-white/5">
                  <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                    Strategy Return Comparison vs Buy &amp; Hold ({leaderboard.symbol})
                  </span>
                  <div className="space-y-1.5">
                    {rows.map((row) => {
                      const val = Number(row.totalReturnPct || 0);
                      const widthPct = Math.max(4, Math.min(100, (Math.abs(val) / maxAbs) * 100));
                      return (
                        <div key={`bar_${row.strategy}`} className="flex items-center gap-3 text-[11px] font-mono">
                          <span className="w-36 truncate font-sans text-slate-300">{row.strategy}</span>
                          <div className="flex-1 h-2.5 rounded-full bg-slate-900/80 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${val >= 0 ? 'bg-[#047857]' : 'bg-red-600'}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                          <span className={`w-16 text-right font-bold ${val >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {val >= 0 ? '+' : ''}{val}%
                          </span>
                        </div>
                      );
                    })}
                    <div className="flex items-center gap-3 text-[11px] font-mono pt-1">
                      <span className="w-36 truncate font-sans text-slate-400 italic">Buy &amp; Hold Benchmark</span>
                      <div className="flex-1 h-2.5 rounded-full bg-slate-900/80 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-500 transition-all duration-300"
                          style={{
                            width: `${Math.max(4, Math.min(100, (Math.abs(Number(rows[0]?.buyAndHoldReturnPct || 0)) / maxAbs) * 100))}%`
                          }}
                        />
                      </div>
                      <span className="w-16 text-right text-slate-300 font-semibold">
                        {Number(rows[0]?.buyAndHoldReturnPct || 0) >= 0 ? '+' : ''}
                        {rows[0]?.buyAndHoldReturnPct}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[10px] uppercase text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 pr-3">Strategy</th>
                    <th className="py-2 pr-3">Return</th>
                    <th className="py-2 pr-3">Buy &amp; Hold</th>
                    <th className="py-2 pr-3">Win Rate</th>
                    <th className="py-2 pr-3">Max DD</th>
                    <th className="py-2">Sharpe</th>
                  </tr>
                </thead>
                <tbody className="font-mono divide-y divide-white/5">
                  {(leaderboard.strategies || []).map((row) => (
                    <tr key={row.strategy}>
                      <td className="py-2.5 pr-3 text-amber-300 font-bold">#{row.rank}</td>
                      <td className="py-2.5 pr-3 font-sans font-semibold text-white">{row.strategy}</td>
                      <td className={`py-2.5 pr-3 font-bold ${row.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {row.totalReturnPct}%
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{row.buyAndHoldReturnPct}%</td>
                      <td className="py-2.5 pr-3 text-cyan-300">{row.winRatePct}%</td>
                      <td className="py-2.5 pr-3 text-rose-400">{row.maxDrawdownPct}%</td>
                      <td className="py-2.5 text-slate-200">{row.sharpeRatio}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(leaderboard.monthlyReturns || []).length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/5">
                <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                  Top Strategy Monthly Return Heatmap ({leaderboard.symbol})
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {leaderboard.monthlyReturns.map((m) => (
                    <div
                      key={m.month}
                      className={`p-2 rounded-lg border text-center font-mono text-[11px] ${
                        m.returnPct >= 0
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                          : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                      }`}
                    >
                      <span className="block text-[9px] text-slate-400">{m.month}</span>
                      <span className="font-bold">{m.returnPct >= 0 ? '+' : ''}{m.returnPct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default PaperBotPanel;
