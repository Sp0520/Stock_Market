import { useState } from 'react';
import { X, Search, TrendingUp, TrendingDown, BarChart2 } from 'lucide-react';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { formatINR } from '../../utils/formatters.js';

const DEFAULT_PINNED = [
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'INFY',
  'ICICIBANK',
  'SBIN',
  'TATAMOTORS',
  'ITC',
  'BHARTIARTL',
  'LT'
];

export function BrokerQuickDock({ open, onClose, onSelectStock, brokerTheme = 'finnexa' }) {
  const { stocksMap, indices } = useMarketData();
  const [filter, setFilter] = useState('');

  if (!open) return null;

  const symbols = DEFAULT_PINNED.filter((s) =>
    !filter.trim() || s.toLowerCase().includes(filter.trim().toLowerCase())
  );

  const badgeLabel =
    brokerTheme === 'groww'
      ? 'Groww Minimal Dock'
      : brokerTheme === 'upstox'
        ? 'Upstox Pro Watchlist'
        : brokerTheme === 'angelone'
          ? 'Angel One Speed Dock'
          : 'Quick Watchlist Dock';

  const nifty = indices?.NIFTY || indices?.['NIFTY 50'] || null;
  const sensex = indices?.SENSEX || null;

  return (
    <aside className="fixed right-0 top-0 bottom-0 z-40 w-80 bg-[#0d111a]/98 border-l border-white/10 shadow-2xl backdrop-blur-xl flex flex-col">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div>
          <div className="text-xs font-extrabold text-white tracking-tight">{badgeLabel}</div>
          <div className="text-[10px] text-slate-400 font-mono">1-Click B / S &amp; Chart</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick watchlist dock"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mini Indices Bar */}
      {(nifty || sensex) && (
        <div className="px-3 py-2 border-b border-white/10 grid grid-cols-2 gap-2 bg-white/[0.02] text-[10px] font-mono">
          {nifty && (
            <div className="p-2 rounded-lg bg-slate-950/60 border border-white/5">
              <div className="text-slate-400">NIFTY 50</div>
              <div className="font-bold text-white">{Number(nifty.value || nifty.price || 0).toLocaleString('en-IN')}</div>
            </div>
          )}
          {sensex && (
            <div className="p-2 rounded-lg bg-slate-950/60 border border-white/5">
              <div className="text-slate-400">SENSEX</div>
              <div className="font-bold text-white">{Number(sensex.value || sensex.price || 0).toLocaleString('en-IN')}</div>
            </div>
          )}
        </div>
      )}

      {/* Search filter */}
      <div className="p-3 border-b border-white/10">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter pinned stocks..."
            className="w-full bg-slate-950 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white focus:outline-none focus:border-cyan-500/50"
          />
        </div>
      </div>

      {/* Watchlist Rows with B / S Quick Actions */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/5">
        {symbols.map((sym) => {
          const quote = stocksMap[sym];
          const price = quote?.price ?? 0;
          const pct = Number(quote?.changePercent ?? 0);
          const isUp = pct >= 0;

          return (
            <div
              key={sym}
              className="px-3.5 py-2.5 hover:bg-white/5 transition-colors flex items-center justify-between gap-2 group"
            >
              <button
                type="button"
                onClick={() => onSelectStock?.(sym)}
                className="text-left min-w-0 flex-1"
              >
                <div className="text-xs font-extrabold text-white truncate">{sym}</div>
                <div className="text-[10px] text-slate-400 font-mono">NSE EQ</div>
              </button>

              <div className="text-right font-mono shrink-0 group-hover:hidden">
                <div className="text-xs font-bold text-white">
                  {price > 0 ? formatINR(price) : '—'}
                </div>
                <div className={`text-[10px] flex items-center justify-end gap-0.5 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {isUp ? <TrendingUp className="w-2.5 h-2.5" /> : <TrendingDown className="w-2.5 h-2.5" />}
                  {isUp ? '+' : ''}{pct.toFixed(2)}%
                </div>
              </div>

              <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title={`Buy ${sym}`}
                  onClick={() => onSelectStock?.(sym)}
                  className="px-2 py-1 rounded text-[10px] font-black bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                >
                  B
                </button>
                <button
                  type="button"
                  title={`Sell ${sym}`}
                  onClick={() => onSelectStock?.(sym)}
                  className="px-2 py-1 rounded text-[10px] font-black bg-rose-500 hover:bg-rose-400 text-white"
                >
                  S
                </button>
                <button
                  type="button"
                  title={`Open ${sym} Chart`}
                  onClick={() => onSelectStock?.(sym)}
                  className="p-1 rounded bg-white/10 hover:bg-white/20 text-slate-200"
                >
                  <BarChart2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
