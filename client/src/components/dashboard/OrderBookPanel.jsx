import { formatINR } from '../../utils/formatters.js';

/**
 * Modular Order Book & Market Depth Panel with dynamic bid/ask volume ratio bars.
 */
export function OrderBookPanel({ selectedSymbol, bids = [], asks = [], visible = true }) {
  const totalBidVol = bids.reduce((sum, b) => sum + (Number(b.qty) || 0), 0);
  const totalAskVol = asks.reduce((sum, a) => sum + (Number(a.qty) || 0), 0);
  const combined = totalBidVol + totalAskVol;
  const bidPct = combined > 0 ? ((totalBidVol / combined) * 100).toFixed(1) : '50.0';
  const askPct = combined > 0 ? ((totalAskVol / combined) * 100).toFixed(1) : '50.0';

  return (
    <div className={`glass-card p-5 space-y-3 bg-slate-950/20 border border-white/10 rounded-3xl ${visible ? 'block' : 'hidden xl:block'}`}>
      <div className="flex items-center justify-between border-b border-white/5 pb-2">
        <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
          Order Book &amp; Market Depth
        </h4>
        <span className="text-[9px] text-cyan-400 font-mono font-bold">{selectedSymbol}</span>
      </div>

      <div className="space-y-4">
        <div className="space-y-1 text-[10px] font-mono">
          <div className="flex justify-between text-slate-500 font-bold mb-1 text-[8.5px] uppercase tracking-wider">
            <span>Bid Price</span>
            <span>Volume (Shares)</span>
          </div>
          {bids.map((b, i) => (
            <div key={i} className="relative flex justify-between items-center py-1 px-1.5 rounded overflow-hidden">
              <div
                className="absolute right-0 top-0 bottom-0 bg-emerald-500/10 transition-all duration-300"
                style={{ width: `${b.pct}%` }}
              />
              <span className="text-emerald-400 font-bold relative z-10">{formatINR(b.price)}</span>
              <span className="text-slate-300 font-bold relative z-10">{Number(b.qty || 0).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-[10px] font-mono">
          <div className="flex justify-between text-slate-500 font-bold mb-1 text-[8.5px] uppercase tracking-wider">
            <span>Ask Price</span>
            <span>Volume (Shares)</span>
          </div>
          {asks.map((a, i) => (
            <div key={i} className="relative flex justify-between items-center py-1 px-1.5 rounded overflow-hidden">
              <div
                className="absolute right-0 top-0 bottom-0 bg-rose-500/10 transition-all duration-300"
                style={{ width: `${a.pct}%` }}
              />
              <span className="text-rose-400 font-bold relative z-10">{formatINR(a.price)}</span>
              <span className="text-slate-300 font-bold relative z-10">{Number(a.qty || 0).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1 pt-1">
          <div className="flex justify-between text-[8px] text-slate-500 font-bold font-mono uppercase">
            <span>Total Bids: {bidPct}%</span>
            <span>Total Asks: {askPct}%</span>
          </div>
          <div className="flex items-center gap-1 h-1.5 rounded-full overflow-hidden bg-slate-950">
            <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${bidPct}%` }} />
            <div className="h-full bg-rose-500 transition-all duration-300" style={{ width: `${askPct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
