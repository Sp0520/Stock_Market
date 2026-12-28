import React, { useMemo } from 'react';
import { BookOpen, Download, Tag } from 'lucide-react';
import { exportRowsToCsv } from '../../utils/exportCsv.js';

export function TradeJournalAnalytics({ journalMap = {}, orders = [], onSelectTag = null, activeTag = '' }) {
  const stats = useMemo(() => {
    const entries = Object.entries(journalMap || {}).filter(([, v]) => v && (v.tag || v.note));
    const orderById = new Map((orders || []).map((o) => [String(o.id), o]));
    const tagMap = new Map();
    let notesCount = 0;

    for (const [orderId, entry] of entries) {
      const tag = String(entry.tag || '').trim() || 'Untagged';
      if (String(entry.note || '').trim()) notesCount += 1;
      const ord = orderById.get(String(orderId));
      const side = String(ord?.type || ord?.side || '').toUpperCase();
      const value = Number(ord?.total || ord?.amount || (Number(ord?.price || 0) * Number(ord?.quantity || 0)) || 0);

      if (!tagMap.has(tag)) {
        tagMap.set(tag, { tag, count: 0, buyCount: 0, sellCount: 0, totalValue: 0 });
      }
      const bucket = tagMap.get(tag);
      bucket.count += 1;
      if (side === 'BUY') bucket.buyCount += 1;
      if (side === 'SELL') bucket.sellCount += 1;
      if (Number.isFinite(value)) bucket.totalValue += value;
    }

    const total = entries.length;
    const byTag = Array.from(tagMap.values())
      .map((item) => ({
        ...item,
        share: total > 0 ? Math.round((item.count / total) * 100) : 0
      }))
      .sort((a, b) => b.count - a.count);

    return { total, notesCount, byTag, entries };
  }, [journalMap, orders]);

  if (stats.total === 0) return null;

  const handleExport = () => {
    const rows = stats.entries.map(([orderId, entry]) => ({
      orderId,
      tag: entry.tag || 'Untagged',
      note: entry.note || '',
      updatedAt: entry.updatedAt || ''
    }));
    exportRowsToCsv('finnexa-trade-journal.csv', rows, [
      { key: 'orderId', label: 'Order ID' },
      { key: 'tag', label: 'Strategy Tag' },
      { key: 'note', label: 'Note' },
      { key: 'updatedAt', label: 'Updated At' }
    ]);
  };

  return (
    <div className="mb-4 p-4 rounded-2xl bg-slate-900/60 border border-slate-700/60 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Trade Journal Analytics</h3>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono">
            {stats.total} tagged · {stats.notesCount} noted
          </span>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600/50 transition"
        >
          <Download className="w-3.5 h-3.5" />
          Export Journal CSV
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {stats.byTag.slice(0, 8).map((item) => {
          const isActive = activeTag === item.tag;
          return (
            <button
              key={item.tag}
              type="button"
              onClick={() => onSelectTag && onSelectTag(isActive ? '' : item.tag)}
              className={`text-left p-2.5 rounded-xl border transition ${
                isActive
                  ? 'bg-cyan-500/15 border-cyan-400/50'
                  : 'bg-slate-800/50 border-slate-700/50 hover:border-slate-500/70'
              }`}
            >
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="inline-flex items-center gap-1 text-slate-100 font-medium truncate">
                  <Tag className="w-3 h-3 text-cyan-400 shrink-0" />
                  {item.tag}
                </span>
                <span className="font-mono text-cyan-300">{item.count} ({item.share}%)</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-700/70 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                  style={{ width: `${Math.max(4, item.share)}%` }}
                />
              </div>
              {(item.buyCount > 0 || item.sellCount > 0) && (
                <div className="mt-1.5 flex items-center gap-2 text-[10px] font-mono text-slate-400">
                  <span className="text-emerald-400">B: {item.buyCount}</span>
                  <span className="text-rose-400">S: {item.sellCount}</span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
