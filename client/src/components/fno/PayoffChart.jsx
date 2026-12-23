import { useMemo } from 'react';
import { formatINR } from '../../utils/formatters.js';

/**
 * Interactive SVG expiration payoff diagram for a single F&O option/future leg.
 */
export function PayoffChart({ spot, strike, premium, side = 'BUY', instrumentType = 'CE', qty = 1 }) {
  const data = useMemo(() => {
    const baseSpot = Number(spot) || Number(strike) || 24000;
    const k = Number(strike) || baseSpot;
    const prem = Number(premium) || 0;
    const q = Math.max(1, Number(qty) || 1);
    const minP = Math.max(1, baseSpot * 0.88);
    const maxP = baseSpot * 1.12;
    const steps = 60;

    const points = [];
    for (let i = 0; i <= steps; i += 1) {
      const s = minP + ((maxP - minP) * i) / steps;
      let unitPnl = 0;
      if (instrumentType === 'FUT') {
        unitPnl = side === 'BUY' ? s - prem : prem - s;
      } else if (instrumentType === 'CE') {
        const intrinsic = Math.max(0, s - k);
        unitPnl = side === 'BUY' ? intrinsic - prem : prem - intrinsic;
      } else {
        const intrinsic = Math.max(0, k - s);
        unitPnl = side === 'BUY' ? intrinsic - prem : prem - intrinsic;
      }
      points.push({ price: s, pnl: unitPnl * q });
    }

    const pnls = points.map((p) => p.pnl);
    const maxPnl = Math.max(...pnls, 100);
    const minPnl = Math.min(...pnls, -100);
    const breakeven =
      instrumentType === 'FUT'
        ? prem
        : instrumentType === 'CE'
          ? k + prem
          : k - prem;

    return { points, minP, maxP, maxPnl, minPnl, breakeven, baseSpot };
  }, [spot, strike, premium, side, instrumentType, qty]);

  const width = 460;
  const height = 170;
  const pad = { top: 16, right: 16, bottom: 24, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const toX = (p) => pad.left + ((p - data.minP) / (data.maxP - data.minP || 1)) * plotW;
  const toY = (v) => pad.top + ((data.maxPnl - v) / (data.maxPnl - data.minPnl || 1)) * plotH;
  const zeroY = Math.max(pad.top, Math.min(pad.top + plotH, toY(0)));

  const linePath = data.points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.price).toFixed(1)} ${toY(pt.pnl).toFixed(1)}`)
    .join(' ');

  const spotX = toX(data.baseSpot);
  const maxProfitLabel =
    (instrumentType === 'FUT') || (side === 'BUY' && instrumentType === 'CE')
      ? 'Unlimited'
      : formatINR(data.maxPnl);
  const maxLossLabel =
    (instrumentType === 'FUT') || (side === 'SELL' && instrumentType === 'CE')
      ? 'Unlimited'
      : formatINR(data.minPnl);

  return (
    <div className="rounded-xl bg-[#0d111a] border border-slate-800 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <span className="text-slate-300 font-semibold">
          Expiry Payoff ({side} {instrumentType}{instrumentType !== 'FUT' ? ` ${strike}` : ''})
        </span>
        <div className="flex items-center gap-3">
          <span className="text-cyan-400">BE: ₹{data.breakeven.toFixed(1)}</span>
          <span className="text-emerald-400">Max P: {maxProfitLabel}</span>
          <span className="text-rose-400">Max L: {maxLossLabel}</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        {/* Zero line */}
        <line x1={pad.left} x2={width - pad.right} y1={zeroY} y2={zeroY} stroke="#475569" strokeDasharray="4 3" strokeWidth="1" />
        {/* Spot vertical marker */}
        <line x1={spotX} x2={spotX} y1={pad.top} y2={height - pad.bottom} stroke="#38bdf8" strokeDasharray="2 3" strokeWidth="1" />
        {/* Payoff curve */}
        <path d={linePath} fill="none" stroke="#22c55e" strokeWidth="2" />
        {/* Y-axis labels */}
        <text x={pad.left - 6} y={pad.top + 4} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
          {Math.round(data.maxPnl).toLocaleString('en-IN')}
        </text>
        <text x={pad.left - 6} y={zeroY + 3} textAnchor="end" fontSize="9" fill="#cbd5e1" fontFamily="monospace">
          0
        </text>
        <text x={pad.left - 6} y={height - pad.bottom} textAnchor="end" fontSize="9" fill="#94a3b8" fontFamily="monospace">
          {Math.round(data.minPnl).toLocaleString('en-IN')}
        </text>
        {/* X-axis labels */}
        <text x={pad.left} y={height - 6} textAnchor="start" fontSize="9" fill="#64748b" fontFamily="monospace">
          ₹{Math.round(data.minP).toLocaleString('en-IN')}
        </text>
        <text x={spotX} y={height - 6} textAnchor="middle" fontSize="9" fill="#38bdf8" fontFamily="monospace">
          Spot ₹{Math.round(data.baseSpot).toLocaleString('en-IN')}
        </text>
        <text x={width - pad.right} y={height - 6} textAnchor="end" fontSize="9" fill="#64748b" fontFamily="monospace">
          ₹{Math.round(data.maxP).toLocaleString('en-IN')}
        </text>
      </svg>
    </div>
  );
}
