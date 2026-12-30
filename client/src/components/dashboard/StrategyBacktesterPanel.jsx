import React, { useState } from 'react';
import { Activity, Play, TrendingUp, TrendingDown, BarChart3, Bot } from 'lucide-react';
import { runStrategyBacktestApi } from '../../services/api/backtest.js';
import { startPaperBot } from '../../services/api.js';

const STRATEGIES = [
  { id: 'SMA_CROSS', label: 'SMA Crossover (9 / 20)' },
  { id: 'EMA_CROSS', label: 'EMA Crossover (9 / 21)' },
  { id: 'RSI_MEAN_REVERSION', label: 'RSI Mean Reversion (32 / 68)' },
  { id: 'MACD_SIGNAL', label: 'MACD Signal Crossover' }
];

const POPULAR_SYMBOLS = ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'TATAMOTORS'];

export function StrategyBacktesterPanel() {
  const [symbol, setSymbol] = useState('RELIANCE');
  const [strategy, setStrategy] = useState('SMA_CROSS');
  const [capital, setCapital] = useState('100000');
  const [days, setDays] = useState('180');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [deployMsg, setDeployMsg] = useState('');
  const [deploying, setDeploying] = useState(false);

  const handleDeployBot = async () => {
    setDeploying(true);
    setDeployMsg('');
    setError('');
    try {
      await startPaperBot({
        symbol,
        strategy,
        capitalPerTrade: Math.min(500000, Math.max(5000, Math.round((Number(capital) || 100000) * 0.25))),
        stopLossPct: 2,
        targetPct: 5,
        trailingStopPct: 1.5,
        maxDailyLoss: 2500
      });
      setDeployMsg(`Deployed ${strategy} paper bot on ${symbol}. View it in AI Trade → Paper Bot.`);
    } catch (err) {
      setError(err.message || 'Unable to deploy paper bot');
    } finally {
      setDeploying(false);
    }
  };

  const handleRun = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = await runStrategyBacktestApi({
        symbol,
        strategy,
        initialCapital: Number(capital) || 100000,
        days: Number(days) || 180
      });
      setResult(data);
    } catch (err) {
      setError(err.message || 'Backtest failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-card p-6 space-y-5 border border-white/10 rounded-2xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-400" />
            Historical Strategy Backtester
          </h3>
          <p className="text-xs text-slate-400">
            Test technical strategies against historical OHLC candles before deploying capital
          </p>
        </div>
      </div>

      <form onSubmit={handleRun} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Symbol
          </label>
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="w-full bg-slate-900/90 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono"
          >
            {POPULAR_SYMBOLS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Strategy
          </label>
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="w-full bg-slate-900/90 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
          >
            {STRATEGIES.map((st) => (
              <option key={st.id} value={st.id}>{st.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
            Capital (₹) / Days
          </label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min="5000"
              step="5000"
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              className="w-2/3 bg-slate-900/90 border border-white/10 rounded-xl px-2.5 py-2 text-xs text-white font-mono"
              aria-label="Initial capital"
            />
            <input
              type="number"
              min="45"
              max="365"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-1/3 bg-slate-900/90 border border-white/10 rounded-xl px-2 py-2 text-xs text-white font-mono"
              aria-label="Lookback days"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition disabled:opacity-60"
        >
          <Play className="w-3.5 h-3.5" />
          {loading ? 'Running...' : 'Run Backtest'}
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-cyan-500/5 border border-cyan-500/20 rounded-xl px-3 py-2">
            <span className="text-[11px] text-slate-300">
              Ready to paper-test <strong className="text-white font-mono">{symbol}</strong> ({strategy}) with trailing stop-loss?
            </span>
            <button
              type="button"
              onClick={handleDeployBot}
              disabled={deploying}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold transition disabled:opacity-60"
            >
              <Bot className="w-3.5 h-3.5" />
              {deploying ? 'Deploying...' : 'Deploy as Paper Bot'}
            </button>
          </div>
          {deployMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              {deployMsg}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Final Equity</div>
              <div className="text-sm font-bold text-white font-mono">
                ₹{Number(result.finalCapital || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Strategy Return</div>
              <div className={`text-sm font-bold font-mono flex items-center gap-1 ${result.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {result.totalReturnPct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                {result.totalReturnPct >= 0 ? '+' : ''}{result.totalReturnPct}%
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Buy &amp; Hold</div>
              <div className="text-sm font-bold text-slate-200 font-mono">
                {result.buyAndHoldReturnPct >= 0 ? '+' : ''}{result.buyAndHoldReturnPct}%
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Win Rate</div>
              <div className="text-sm font-bold text-cyan-300 font-mono">
                {result.winRatePct}% ({result.winningTrades}/{result.totalTrades})
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Max Drawdown</div>
              <div className="text-sm font-bold text-rose-400 font-mono">
                -{result.maxDrawdownPct}%
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
              <div className="text-[10px] text-slate-400">Sharpe Ratio</div>
              <div className="text-sm font-bold text-white font-mono flex items-center gap-1">
                <Activity className="w-3.5 h-3.5 text-amber-400" />
                {result.sharpeRatio}
              </div>
            </div>
          </div>

          {Array.isArray(result.trades) && result.trades.length > 0 && (
            <div className="overflow-x-auto border border-white/5 rounded-xl">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-white/5 text-[10px] text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2">Entry</th>
                    <th className="px-3 py-2">Exit</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Buy ₹</th>
                    <th className="px-3 py-2 text-right">Sell ₹</th>
                    <th className="px-3 py-2 text-right">P&amp;L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {result.trades.slice(-6).reverse().map((tr, idx) => (
                    <tr key={`${tr.entryDate}_${idx}`} className="hover:bg-white/5">
                      <td className="px-3 py-2 text-slate-300">{tr.entryDate}</td>
                      <td className="px-3 py-2 text-slate-300">{tr.exitDate}</td>
                      <td className="px-3 py-2 text-right text-slate-200">{tr.qty}</td>
                      <td className="px-3 py-2 text-right text-slate-200">₹{tr.entryPrice}</td>
                      <td className="px-3 py-2 text-right text-slate-200">₹{tr.exitPrice}</td>
                      <td className={`px-3 py-2 text-right font-bold ${tr.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {tr.pnl >= 0 ? '+' : ''}₹{tr.pnl.toLocaleString('en-IN')} ({tr.returnPct}%)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
