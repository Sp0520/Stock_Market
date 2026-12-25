import { useEffect, useState, useRef } from 'react';
import {
  Search, TrendingUp, BarChart3, Briefcase, Wallet, Calculator,
  Star, Newspaper, Sparkles, Layers, Receipt, Landmark, PieChart,
  Repeat, ShieldAlert, User, ArrowRight, Command
} from 'lucide-react';
import { searchStocks } from '../../services/api.js';
import { StockAvatar } from './StockAvatar.jsx';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', hint: 'Overview & net worth', Icon: TrendingUp },
  { id: 'markets', label: 'Markets', hint: 'NSE / BSE indices & directory', Icon: BarChart3 },
  { id: 'stocks', label: 'Trading Terminal', hint: 'Charts & quick order pad', Icon: TrendingUp },
  { id: 'fno', label: 'Futures & Options', hint: 'Option chain & Greeks', Icon: Layers },
  { id: 'portfolio', label: 'Portfolio', hint: 'Holdings, P&L & allocation', Icon: Briefcase },
  { id: 'orders', label: 'Orders & Ledger', hint: 'Trades, triggers & CSV export', Icon: Receipt },
  { id: 'wallet', label: 'Wallet & Broker API', hint: 'UPI, Razorpay & live brokers', Icon: Wallet },
  { id: 'ipo', label: 'IPO Hub', hint: 'Upcoming & live IPO bids', Icon: Landmark },
  { id: 'mutual-funds', label: 'Mutual Funds', hint: 'Direct-growth funds', Icon: PieChart },
  { id: 'sip', label: 'SIP Planner', hint: 'Systematic investing plans', Icon: Repeat },
  { id: 'calculators', label: 'Calculators', hint: 'SIP, EMI, CAGR & brokerage', Icon: Calculator },
  { id: 'watchlist', label: 'Watchlist', hint: 'Tracked stocks & alerts', Icon: Star },
  { id: 'news', label: 'Market News', hint: 'Live Indian headlines', Icon: Newspaper },
  { id: 'ai', label: 'AI Insights', hint: 'Dynamic health & sector analysis', Icon: Sparkles },
  { id: 'profile', label: 'Profile & KYC', hint: 'Account & PAN details', Icon: User }
];

export function CommandPalette({ isOpen, onClose, onNavigate, onSelectStock, isAdmin = false }) {
  const [query, setQuery] = useState('');
  const [stockResults, setStockResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-cmd-index="${selectedIndex}"]`);
    if (activeEl?.scrollIntoView) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setStockResults([]);
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const trimmed = query.trim();
    if (!trimmed) {
      setStockResults([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchStocks(trimmed);
        if (!cancelled) {
          setStockResults(Array.isArray(results) ? results.slice(0, 8) : []);
          setSelectedIndex(0);
        }
      } catch {
        if (!cancelled) setStockResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  if (!isOpen) return null;

  const lower = query.trim().toLowerCase();
  const availablePages = isAdmin
    ? [...PAGES, { id: 'admin', label: 'Owner Console', hint: 'Admin analytics & controls', Icon: ShieldAlert }]
    : PAGES;

  const filteredPages = lower
    ? availablePages.filter(
        (p) => p.label.toLowerCase().includes(lower) || p.hint.toLowerCase().includes(lower) || p.id.includes(lower)
      ).slice(0, 6)
    : availablePages.slice(0, 8);

  const combinedItems = [
    ...stockResults.map((s) => ({ kind: 'stock', key: `s_${s.symbol}`, stock: s })),
    ...filteredPages.map((p) => ({ kind: 'page', key: `p_${p.id}`, page: p }))
  ];

  const handleChoose = (item) => {
    if (!item) return;
    if (item.kind === 'stock') {
      onSelectStock(item.stock.symbol);
    } else {
      onNavigate(item.page.id);
    }
    onClose();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (combinedItems.length ? (prev + 1) % combinedItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        combinedItems.length ? (prev - 1 + combinedItems.length) % combinedItems.length : 0
      );
    } else if (e.key === 'Enter' && combinedItems[selectedIndex]) {
      e.preventDefault();
      handleChoose(combinedItems[selectedIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9998] flex items-start justify-center pt-[10vh] px-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#111622] border border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800">
          <Search className="w-4 h-4 text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={combinedItems[selectedIndex] ? `cmd-opt-${selectedIndex}` : undefined}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search NSE/BSE stocks or jump to any page..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
        </div>

        <div
          ref={listRef}
          id="command-palette-listbox"
          role="listbox"
          aria-label="Search results"
          className="max-h-[55vh] overflow-y-auto p-2 space-y-1"
        >
          {loading && (
            <div className="px-3 py-2 text-xs text-slate-400 font-mono">Searching 7,900+ listings...</div>
          )}

          {combinedItems.length === 0 && !loading && (
            <div className="px-3 py-8 text-center text-xs text-slate-400">
              No matching stocks or pages for “{query}”.
            </div>
          )}

          {combinedItems.map((item, idx) => {
            const active = idx === selectedIndex;
            if (item.kind === 'stock') {
              const s = item.stock;
              const isPos = Number(s.changePercent) >= 0;
              return (
                <button
                  key={item.key}
                  id={`cmd-opt-${idx}`}
                  data-cmd-index={idx}
                  role="option"
                  aria-selected={active}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleChoose(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    active ? 'bg-blue-600/20 border border-blue-500/30' : 'border border-transparent hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StockAvatar symbol={s.displaySymbol || s.symbol} name={s.name} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white font-mono">{s.displaySymbol || s.symbol}</span>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {s.exchange || 'NSE'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">{s.name}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {typeof s.price === 'number' && s.price > 0 ? (
                      <>
                        <div className="text-xs font-mono font-semibold text-white">
                          ₹{s.price.toLocaleString('en-IN')}
                        </div>
                        <div className={`text-[10px] font-mono ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {isPos ? '+' : ''}{Number(s.changePercent || 0).toFixed(2)}%
                        </div>
                      </>
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </div>
                </button>
              );
            }

            const p = item.page;
            const Icon = p.Icon;
            return (
              <button
                key={item.key}
                id={`cmd-opt-${idx}`}
                data-cmd-index={idx}
                role="option"
                aria-selected={active}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => handleChoose(item)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                  active ? 'bg-blue-600/20 border border-blue-500/30' : 'border border-transparent hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-800/90 flex items-center justify-center text-blue-300 shrink-0">
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{p.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">{p.hint}</div>
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              </button>
            );
          })}
        </div>

        <div className="px-4 py-2 border-t border-slate-800 bg-[#0d111a] flex items-center justify-between text-[10px] font-mono text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Command className="w-3 h-3" /> Ctrl+K anywhere to jump
          </span>
          <span>↑↓ Navigate • Enter Select</span>
        </div>
      </div>
    </div>
  );
}
