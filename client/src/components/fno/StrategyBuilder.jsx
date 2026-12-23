import { useMemo, useState } from 'react';
import { formatINR } from '../../utils/formatters.js';

const STRATEGIES = [
  {
    id: 'LONG_STRADDLE',
    name: 'Long Straddle',
    bias: 'High Volatility',
    buildLegs: (atm, step, p) => [
      { side: 'BUY', type: 'CE', strike: atm, premium: p.atmCe },
      { side: 'BUY', type: 'PE', strike: atm, premium: p.atmPe }
    ]
  },
  {
    id: 'SHORT_STRADDLE',
    name: 'Short Straddle',
    bias: 'Range-Bound',
    buildLegs: (atm, step, p) => [
      { side: 'SELL', type: 'CE', strike: atm, premium: p.atmCe },
      { side: 'SELL', type: 'PE', strike: atm, premium: p.atmPe }
    ]
  },
  {
    id: 'LONG_STRANGLE',
    name: 'Long Strangle',
    bias: 'Big Move',
    buildLegs: (atm, step, p) => [
      { side: 'BUY', type: 'CE', strike: atm + step * 2, premium: p.otmCe },
      { side: 'BUY', type: 'PE', strike: atm - step * 2, premium: p.otmPe }
    ]
  },
  {
    id: 'BULL_CALL_SPREAD',
    name: 'Bull Call Spread',
    bias: 'Moderately Bullish',
    buildLegs: (atm, step, p) => [
      { side: 'BUY', type: 'CE', strike: atm, premium: p.atmCe },
      { side: 'SELL', type: 'CE', strike: atm + step * 2, premium: p.otmCe }
    ]
  },
  {
    id: 'BEAR_PUT_SPREAD',
    name: 'Bear Put Spread',
    bias: 'Moderately Bearish',
    buildLegs: (atm, step, p) => [
      { side: 'BUY', type: 'PE', strike: atm, premium: p.atmPe },
      { side: 'SELL', type: 'PE', strike: atm - step * 2, premium: p.otmPe }
    ]
  },
  {
    id: 'IRON_CONDOR',
    name: 'Iron Condor',
    bias: 'Low Volatility',
    buildLegs: (atm, step, p) => [
      { side: 'SELL', type: 'CE', strike: atm + step * 2, premium: p.otmCe },
      { side: 'BUY', type: 'CE', strike: atm + step * 4, premium: p.wingCe },
      { side: 'SELL', type: 'PE', strike: atm - step * 2, premium: p.otmPe },
      { side: 'BUY', type: 'PE', strike: atm - step * 4, premium: p.wingPe }
    ]
  }
];

function legPnl(leg, expirySpot) {
  const intrinsic =
    leg.type === 'CE'
      ? Math.max(0, expirySpot - leg.strike)
      : Math.max(0, leg.strike - expirySpot);
  return leg.side === 'BUY' ? intrinsic - leg.premium : leg.premium - intrinsic;
}

export function StrategyBuilder({ spotPrice = 24500, lotSize = 25, symbol = 'NIFTY 50' }) {
  const [strategyId, setStrategyId] = useState('IRON_CONDOR');
  const [lots, setLots] = useState(1);

  const computed = useMemo(() => {
    const spot = Number(spotPrice) || 24500;
    const step = spot > 10000 ? 100 : spot > 1000 ? 50 : 10;
    const atm = Math.round(spot / step) * step;
    const premiums = {
      atmCe: Number((spot * 0.011).toFixed(1)),
      atmPe: Number((spot * 0.0105).toFixed(1)),
      otmCe: Number((spot * 0.0055).toFixed(1)),
      otmPe: Number((spot * 0.0052).toFixed(1)),
      wingCe: Number((spot * 0.0022).toFixed(1)),
      wingPe: Number((spot * 0.002).toFixed(1))
    };

    const strat = STRATEGIES.find((s) => s.id === strategyId) || STRATEGIES[0];
    const legs = strat.buildLegs(atm, step, premiums);
    const qty = Math.max(1, Number(lots) || 1) * Math.max(1, Number(lotSize) || 1);

    const netFlow = legs.reduce((sum, l) => sum + (l.side === 'SELL' ? l.premium : -l.premium), 0) * qty;
    const minP = atm - step * 8;
    const maxP = atm + step * 8;
    const steps = 80;
    const points = [];
    for (let i = 0; i <= steps; i += 1) {
      const s = minP + ((maxP - minP) * i) / steps;
      const total = legs.reduce((sum, l) => sum + legPnl(l, s), 0) * qty;
      points.push({ price: s, pnl: total });
    }

    const pnls = points.map((p) => p.pnl);
    const maxProfit = Math.max(...pnls);
    const maxLoss = Math.min(...pnls);

    // Find zero-crossing breakevens
    const breakevens = [];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      if ((a.pnl <= 0 && b.pnl >= 0) || (a.pnl >= 0 && b.pnl <= 0)) {
        const ratio = Math.abs(a.pnl) / (Math.abs(a.pnl) + Math.abs(b.pnl) || 1);
        breakevens.push(Math.round(a.price + (b.price - a.price) * ratio));
      }
    }

    return { strat, legs, spot, minP, maxP, points, maxProfit, maxLoss, netFlow, breakevens, qty };
  }, [strategyId, spotPrice, lotSize, lots]);

  const width = 560;
  const height = 190;
  const pad = { top: 18, right: 20, bottom: 26, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMax = Math.max(computed.maxProfit, 500);
  const yMin = Math.min(computed.maxLoss, -500);
  const toX = (p) => pad.left + ((p - computed.minP) / (computed.maxP - computed.minP || 1)) * plotW;
  const toY = (v) => pad.top + ((yMax - v) / (yMax - yMin || 1)) * plotH;
  const zeroY = Math.max(pad.top, Math.min(pad.top + plotH, toY(0)));
  const spotX = toX(computed.spot);

  const linePath = computed.points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.price).toFixed(1)} ${toY(pt.pnl).toFixed(1)}`)
    .join(' ');

  return (
    <div className="glass-card rounded-2xl border border-white/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white">Multi-Leg Options Strategy Builder</h3>
          <p className="text-[11px] font-mono text-slate-400">
            {symbol} • Spot ₹{computed.spot.toLocaleString('en-IN')} • {computed.strat.bias}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="text-slate-400">Lots:</span>
          <input
            type="number"
            min="1"
            max="50"
            value={lots}
            onChange={(e) => setLots(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="w-16 glass-input py-1 px-2 text-center text-white"
          />
        </div>
      </div>

      {/* Strategy selector chips */}
      <div className="flex flex-wrap gap-1.5">
        {STRATEGIES.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStrategyId(s.id)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors border ${
              strategyId === s.id
                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'
            }`}
          >
            {s.name}
          </button>
        ))}
      </div>

      {/* Key metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
        <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5">
          <span className="text-[9px] text-slate-400 block font-sans">Net {computed.netFlow >= 0 ? 'Credit' : 'Debit'}</span>
          <span className={`font-bold ${computed.netFlow >= 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
            {formatINR(Math.abs(computed.netFlow))}
          </span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5">
          <span className="text-[9px] text-slate-400 block font-sans">Max Profit (Range)</span>
          <span className="font-bold text-emerald-400">{formatINR(computed.maxProfit)}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5">
          <span className="text-[9px] text-slate-400 block font-sans">Max Loss (Range)</span>
          <span className="font-bold text-rose-400">{formatINR(computed.maxLoss)}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-950/60 border border-white/5">
          <span className="text-[9px] text-slate-400 block font-sans">Breakeven(s)</span>
          <span className="font-bold text-cyan-300">
            {computed.breakevens.length ? computed.breakevens.map((b) => `₹${b}`).join(', ') : '—'}
          </span>
        </div>
      </div>

      {/* Combined SVG Payoff Curve */}
      <div className="rounded-xl bg-[#0d111a] border border-slate-800 p-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44 overflow-visible">
          <line x1={pad.left} x2={width - pad.right} y1={zeroY} y2={zeroY} stroke="#475569" strokeDasharray="4 3" />
          <line x1={spotX} x2={spotX} y1={pad.top} y2={height - pad.bottom} stroke="#38bdf8" strokeDasharray="2 3" />
          <path d={linePath} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
          <text x={pad.left - 6} y={pad.top + 4} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
            {Math.round(yMax).toLocaleString('en-IN')}
          </text>
          <text x={pad.left - 6} y={zeroY + 3} textAnchor="end" fontSize="9" fill="#cbd5e1" fontFamily="monospace">0</text>
          <text x={pad.left - 6} y={height - pad.bottom} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
            {Math.round(yMin).toLocaleString('en-IN')}
          </text>
          <text x={spotX} y={height - 6} textAnchor="middle" fontSize="9" fill="#38bdf8" fontFamily="monospace">
            Spot ₹{Math.round(computed.spot).toLocaleString('en-IN')}
          </text>
        </svg>
      </div>

      {/* Legs breakdown */}
      <div className="flex flex-wrap gap-2 text-[10px] font-mono">
        {computed.legs.map((l, i) => (
          <span
            key={i}
            className={`px-2.5 py-1 rounded-lg border ${
              l.side === 'BUY'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
          >
            {l.side} {l.strike} {l.type} @ ₹{l.premium}
          </span>
        ))}
      </div>
    </div>
  );
}
