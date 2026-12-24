import { useState } from 'react';
import { GitBranch } from 'lucide-react';
import { getApiBaseUrl, getAuthHeaders, handleApiResponse } from '../../services/api/core.js';

export function BracketOrderPanel({ onCreated, toast }) {
  const [form, setForm] = useState({
    symbol: 'RELIANCE',
    side: 'SELL',
    qty: '1',
    targetPrice: '',
    stopLossPrice: ''
  });
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/orders/triggers/bracket`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          symbol: form.symbol,
          side: form.side,
          qty: Number(form.qty),
          targetPrice: Number(form.targetPrice),
          stopLossPrice: Number(form.stopLossPrice),
          autoExecute: true
        })
      });
      const json = await handleApiResponse(res);
      toast?.success(json.message || 'OCO Bracket order placed.');
      setForm((p) => ({ ...p, targetPrice: '', stopLossPrice: '' }));
      onCreated?.();
    } catch (err) {
      toast?.error(err.message || 'Could not place OCO Bracket order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pt-4 border-t border-white/10 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
          <GitBranch className="w-3.5 h-3.5" />
          OCO Bracket Order (Target + Stop-Loss)
        </div>
        <span className="text-[10px] font-mono text-slate-400">
          When one leg triggers, the sibling leg cancels automatically
        </span>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
        <input
          type="text"
          required
          value={form.symbol}
          onChange={(e) => setForm((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))}
          placeholder="Symbol"
          className="glass-input px-3 py-2 text-xs text-white font-mono uppercase"
        />
        <select
          value={form.side}
          onChange={(e) => setForm((p) => ({ ...p, side: e.target.value }))}
          className="glass-input px-3 py-2 text-xs text-white bg-slate-950"
        >
          <option value="SELL">SELL Bracket</option>
          <option value="BUY">BUY Bracket</option>
        </select>
        <input
          type="number"
          min="1"
          step="1"
          required
          value={form.qty}
          onChange={(e) => setForm((p) => ({ ...p, qty: e.target.value }))}
          placeholder="Qty"
          className="glass-input px-3 py-2 text-xs text-white font-mono"
        />
        <input
          type="number"
          min="0.05"
          step="0.05"
          required
          value={form.targetPrice}
          onChange={(e) => setForm((p) => ({ ...p, targetPrice: e.target.value }))}
          placeholder="Target ₹"
          className="glass-input px-3 py-2 text-xs text-white font-mono"
        />
        <input
          type="number"
          min="0.05"
          step="0.05"
          required
          value={form.stopLossPrice}
          onChange={(e) => setForm((p) => ({ ...p, stopLossPrice: e.target.value }))}
          placeholder="Stop-Loss ₹"
          className="glass-input px-3 py-2 text-xs text-white font-mono"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-3 py-2 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-60"
        >
          {busy ? 'Placing...' : 'Place OCO'}
        </button>
      </form>
    </div>
  );
}
