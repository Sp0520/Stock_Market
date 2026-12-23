import { useState } from 'react';
import { Scale } from 'lucide-react';
import { formatINR } from '../../utils/formatters.js';

/**
 * Interactive Portfolio Rebalancer Calculator:
 * Takes current Stocks / Mutual Funds / Cash balances and computes exact ₹ BUY/SELL actions
 * to align with the user's target asset allocation.
 */
export function PortfolioRebalancer({ stocksValue = 0, mfValue = 0, cashValue = 0 }) {
  const [targetStocks, setTargetStocks] = useState(60);
  const [targetMf, setTargetMf] = useState(30);
  const [targetCash, setTargetCash] = useState(10);

  const curStocks = Math.max(0, Number(stocksValue) || 0);
  const curMf = Math.max(0, Number(mfValue) || 0);
  const curCash = Math.max(0, Number(cashValue) || 0);
  const total = curStocks + curMf + curCash;
  const targetSum = targetStocks + targetMf + targetCash;

  const rows = [
    { label: 'Direct Equities (Stocks)', current: curStocks, targetPct: targetStocks, setTarget: setTargetStocks, color: 'text-cyan-300' },
    { label: 'Mutual Funds / SIPs', current: curMf, targetPct: targetMf, setTarget: setTargetMf, color: 'text-emerald-300' },
    { label: 'Cash / Margin Reserve', current: curCash, targetPct: targetCash, setTarget: setTargetCash, color: 'text-amber-300' }
  ].map((row) => {
    const currentPct = total > 0 ? (row.current / total) * 100 : 0;
    const desiredAmount = targetSum > 0 ? (total * row.targetPct) / targetSum : 0;
    const diff = desiredAmount - row.current;
    const action = Math.abs(diff) < 100 ? 'ON TARGET' : diff > 0 ? 'BUY' : 'SELL';
    return { ...row, currentPct, desiredAmount, diff, action };
  });

  return (
    <div className="glass-card rounded-2xl border border-white/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-bold text-white">Portfolio Rebalancer Calculator</h3>
        </div>
        <span
          className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${
            targetSum === 100
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
          }`}
        >
          Target Sum: {targetSum}% {targetSum !== 100 ? '(auto-normalized)' : '✓'}
        </span>
      </div>

      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.label} className="p-3.5 rounded-xl bg-slate-950/60 border border-white/5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className={`font-bold ${r.color}`}>{r.label}</span>
                <span className="text-slate-400 font-mono text-[11px] ml-2">
                  Current: {formatINR(r.current)} ({r.currentPct.toFixed(1)}%)
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                  r.action === 'BUY'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : r.action === 'SELL'
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-slate-700/60 text-slate-300'
                }`}
              >
                {r.action === 'ON TARGET' ? 'ON TARGET' : `${r.action} ${formatINR(Math.abs(r.diff))}`}
              </span>
            </div>

            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="text-slate-400 w-20">Target %:</span>
              <input
                type="range"
                min="0"
                max="100"
                value={r.targetPct}
                onChange={(e) => r.setTarget(parseInt(e.target.value, 10) || 0)}
                className="flex-1 accent-cyan-400"
              />
              <span className="w-10 text-right font-bold text-white">{r.targetPct}%</span>
              <span className="text-slate-400 w-24 text-right">{formatINR(r.desiredAmount)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
