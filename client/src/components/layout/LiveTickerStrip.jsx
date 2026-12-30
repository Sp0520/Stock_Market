import { useMarketData } from '../../context/MarketDataContext.jsx';
import { formatINR } from '../../utils/formatters.js';

/**
 * Smooth scrolling live market ticker ribbon (pauses on hover).
 * Powered directly by the shared SSE MarketDataContext.
 */
export function LiveTickerStrip({ onSelectStock }) {
  const { indices, stocksMap, connected } = useMarketData();

  const indexItems = Array.isArray(indices) ? indices.slice(0, 8) : [];
  const stockItems = Object.values(stocksMap || {}).slice(0, 10);
  const items = [
    ...indexItems.map((idx) => ({
      symbol: idx.symbol,
      label: idx.name || idx.symbol,
      price: idx.price,
      changePercent: idx.changePercent,
      isIndex: true
    })),
    ...stockItems.map((s) => ({
      symbol: s.symbol,
      label: String(s.symbol || '').replace(/\.NS$|\.BO$/i, ''),
      price: s.price,
      changePercent: s.changePercent,
      isIndex: false
    }))
  ].filter((item) => item.symbol && Number(item.price) > 0);

  if (items.length === 0) return null;

  // Duplicate list once for seamless infinite CSS marquee loop
  const track = [...items, ...items];

  return (
    <div className="w-full overflow-hidden border-b border-slate-200 dark:border-slate-800/80 bg-[#090d14]/90 backdrop-blur-sm relative group">
      <div className="flex items-center">
        <div className="shrink-0 z-10 px-3 py-1.5 bg-[#090d14] border-r border-slate-800 flex items-center gap-1.5 text-[9px] font-mono font-bold tracking-wider uppercase text-slate-300">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              connected ? 'bg-[#047857]' : 'bg-amber-500'
            }`}
          />
          {connected ? 'Simulated' : 'Delayed'}
        </div>

        <div className="overflow-hidden flex-1">
          <div className="marquee-track flex items-center gap-6 py-1.5 px-4 whitespace-nowrap w-max">
            {track.map((item, i) => {
              const chg = Number(item.changePercent ?? 0);
              const isPos = chg >= 0;
              return (
                <button
                  key={`${item.symbol}_${i}`}
                  type="button"
                  onClick={() => onSelectStock && onSelectStock(item.symbol)}
                  className="inline-flex items-center gap-2 text-[11px] font-mono hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <span className="font-semibold text-slate-200">{item.label}</span>
                  <span className="text-slate-100">
                    {item.isIndex
                      ? Number(item.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
                      : formatINR(item.price)}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                      isPos
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {isPos ? '▲' : '▼'} {isPos ? '+' : ''}{chg.toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
