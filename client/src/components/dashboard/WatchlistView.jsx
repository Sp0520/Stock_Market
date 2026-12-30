import React, { useState, useEffect } from 'react';
import { Trash2, TrendingUp, TrendingDown, Eye, Plus, Search, Bell, FolderPlus, X } from 'lucide-react';
import { fetchWatchlist, addToWatchlist, removeFromWatchlist, fetchStocksList } from '../../services/api.js';
import {
  fetchWatchlistGroupsApi,
  createWatchlistGroupApi,
  updateWatchlistGroupApi,
  deleteWatchlistGroupApi
} from '../../services/api/watchlists.js';
import { formatINR } from '../../utils/formatters.js';
import { Card3D } from '../common/Card3D.jsx';
import { useToast } from '../common/ToastProvider.jsx';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { SkeletonLoader } from '../common/SkeletonLoader.jsx';
import { EmptyState } from '../common/EmptyState.jsx';
import { StockAvatar } from '../common/StockAvatar.jsx';
import { Sparkline } from '../common/Sparkline.jsx';

export const WatchlistView = ({ onSelectStock }) => {
  const toast = useToast();
  const { getLiveQuote, alerts, addAlert, removeAlert } = useMarketData();
  const [alertSymbol, setAlertSymbol] = useState('RELIANCE');
  const [alertCondition, setAlertCondition] = useState('ABOVE');
  const [alertTarget, setAlertTarget] = useState('');

  const handleCreateAlert = (e) => {
    e.preventDefault();
    const created = addAlert({ symbol: alertSymbol, condition: alertCondition, targetPrice: alertTarget });
    if (!created) {
      toast.warning('Enter a valid stock symbol and positive target price.');
      return;
    }
    setAlertTarget('');
    toast.success(`Alert set: ${created.symbol} ${created.condition} ₹${created.targetPrice}`);
  };
  const [watchlist, setWatchlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [allStocks, setAllStocks] = useState([]);
  const [groups, setGroups] = useState([]);
  const [activeGroupId, setActiveGroupId] = useState('wl_primary');
  const [newGroupName, setNewGroupName] = useState('');
  const [showNewGroupInput, setShowNewGroupInput] = useState(false);
  const [sortBy, setSortBy] = useState('DEFAULT'); // DEFAULT | CHANGE_DESC | PRICE_DESC | ALPHA

  const loadGroups = async () => {
    try {
      const data = await fetchWatchlistGroupsApi();
      if (Array.isArray(data) && data.length > 0) {
        setGroups(data);
      }
    } catch {
      // ignore if offline or guest
    }
  };

  const loadWatchlist = async () => {
    try {
      setLoading(true);
      const list = await fetchWatchlist();
      setWatchlist(list);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to load watchlist');
    } finally {
      setLoading(false);
    }
  };

  const loadAllStocks = async () => {
    try {
      const list = await fetchStocksList();
      setAllStocks(list);
    } catch (err) {
      console.warn("Failed to prefetch stock database for search autocomplete");
    }
  };

  useEffect(() => {
    loadWatchlist();
    loadAllStocks();
    loadGroups();
  }, []);

  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    if (q.trim().length > 0) {
      const filtered = allStocks.filter(s => 
        s.symbol.toLowerCase().includes(q.toLowerCase()) ||
        s.name.toLowerCase().includes(q.toLowerCase())
      ).slice(0, 5);
      setSearchResults(filtered);
    } else {
      setSearchResults([]);
    }
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId);
  const isCustomGroup = activeGroup && !activeGroup.isDefault;

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    try {
      const created = await createWatchlistGroupApi(trimmed, []);
      setGroups((prev) => [...prev, created]);
      setActiveGroupId(created.id);
      setNewGroupName('');
      setShowNewGroupInput(false);
      toast.success(`Watchlist "${created.name}" created.`);
    } catch (err) {
      toast.error(err.message || 'Could not create watchlist');
    }
  };

  const handleDeleteGroup = async (groupId) => {
    try {
      await deleteWatchlistGroupApi(groupId);
      setGroups((prev) => prev.filter((g) => g.id !== groupId));
      setActiveGroupId('wl_primary');
      toast.success('Watchlist deleted.');
    } catch (err) {
      toast.error(err.message || 'Could not delete watchlist');
    }
  };

  const handleAddStock = async (symbol) => {
    try {
      if (isCustomGroup) {
        const updated = await updateWatchlistGroupApi(activeGroup.id, { addSymbol: symbol });
        setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      } else {
        await addToWatchlist(symbol);
        await loadWatchlist();
      }
      setSearchQuery('');
      setSearchResults([]);
    } catch (err) {
      toast.error(err.message || 'Failed to add to watchlist');
    }
  };

  const handleRemoveStock = async (symbol) => {
    try {
      if (isCustomGroup) {
        const updated = await updateWatchlistGroupApi(activeGroup.id, { removeSymbol: symbol });
        setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      } else {
        await removeFromWatchlist(symbol);
        await loadWatchlist();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to remove from watchlist');
    }
  };

  const displayedWatchlist = isCustomGroup
    ? (activeGroup.symbols || []).map((sym) => {
        const found = allStocks.find((s) => s.symbol === sym) || watchlist.find((w) => w.symbol === sym);
        return found || { symbol: sym, name: sym, price: 0, change: 0, changePercent: 0 };
      })
    : watchlist;

  if (loading && watchlist.length === 0) {
    return <SkeletonLoader variant="cards" count={6} />;
  }

  if (error) {
    return (
      <div className="glass-card p-8 text-center max-w-md mx-auto my-10 space-y-4">
        <h3 className="text-lg font-bold text-rose-400">🔒 Login Required</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          You must be logged in to view and modify your database stock watchlist.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Eye className="w-5 h-5 text-cyan-400" />
            Watchlist
          </h2>
          <p className="text-xs text-slate-400">Monitor and quickly buy your favorite Indian companies</p>
        </div>

        {/* Watchlist Symbol Search Add Box */}
        <div className="relative w-full max-w-sm">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search symbol to add (e.g. TCS, INFY)..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="w-full glass-input pl-10 text-xs text-white"
            />
          </div>

          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-slate-900 border border-white/10 rounded-xl p-1.5 shadow-2xl z-50 divide-y divide-white/5">
              {searchResults.map((stock) => (
                <div
                  key={stock.symbol}
                  onClick={() => handleAddStock(stock.symbol)}
                  className="flex items-center justify-between p-2.5 hover:bg-white/5 rounded-lg cursor-pointer transition-colors text-xs"
                >
                  <div>
                    <span className="font-extrabold text-white">{stock.symbol}</span>
                    <span className="text-slate-400 ml-2 font-medium">{stock.name}</span>
                  </div>
                  <Plus className="w-4 h-4 text-cyan-400 hover:scale-110 transition-transform" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Named Watchlist Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(groups.length > 0 ? groups : [{ id: 'wl_primary', name: 'Primary Watchlist', isDefault: true }]).map((grp) => (
          <div
            key={grp.id}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              activeGroupId === grp.id
                ? 'bg-emerald-600/15 text-[#047857] border-[#047857]/40'
                : 'bg-white/5 text-slate-400 hover:text-white border-white/10'
            }`}
          >
            <button type="button" onClick={() => setActiveGroupId(grp.id)}>
              {grp.name}
            </button>
            {!grp.isDefault && (
              <button
                type="button"
                title="Delete watchlist"
                onClick={() => handleDeleteGroup(grp.id)}
                className="text-slate-400 hover:text-rose-400"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}

        {showNewGroupInput ? (
          <form onSubmit={handleCreateGroup} className="inline-flex items-center gap-1.5">
            <input
              type="text"
              placeholder="List name..."
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="glass-input px-2.5 py-1 text-xs text-white w-32"
              autoFocus
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#047857] hover:bg-[#065f46] text-white text-white-keep"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setShowNewGroupInput(false)}
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewGroupInput(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10"
          >
            <FolderPlus className="w-3.5 h-3.5 text-cyan-400" />
            New List
          </button>
        )}

        <div className="flex items-center gap-1 ml-auto text-[11px]" role="group" aria-label="Sort watchlist">
          {[
            { id: 'DEFAULT', label: 'Default' },
            { id: 'CHANGE_DESC', label: '% Chg' },
            { id: 'PRICE_DESC', label: 'Price' },
            { id: 'ALPHA', label: 'A–Z' }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`px-2.5 py-1 rounded-lg font-semibold border transition-colors ${
                sortBy === opt.id
                  ? 'bg-[#047857] text-white text-white-keep border-[#047857]'
                  : 'bg-slate-900/40 text-slate-400 border-white/10 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {displayedWatchlist.length === 0 ? (
        <div className="glass-card p-12 text-center text-slate-400 text-xs font-semibold max-w-md mx-auto space-y-4">
          <p>Your watchlist is currently empty.</p>
          <p className="text-[11px] font-normal text-slate-500">
            Use the search box above to add stocks and keep track of daily market changes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[...displayedWatchlist]
            .map((rawStock) => {
              const live = getLiveQuote(rawStock.symbol);
              return live
                ? { ...rawStock, price: live.price, change: live.change, changePercent: live.changePercent }
                : rawStock;
            })
            .sort((a, b) => {
              if (sortBy === 'CHANGE_DESC') return Number(b.changePercent || 0) - Number(a.changePercent || 0);
              if (sortBy === 'PRICE_DESC') return Number(b.price || 0) - Number(a.price || 0);
              if (sortBy === 'ALPHA') return String(a.symbol || '').localeCompare(String(b.symbol || ''));
              return 0;
            })
            .map((stock) => {
            const isUp = stock.change >= 0;
            return (
              <Card3D 
                key={stock.symbol} 
                className="p-5 relative border border-white/5 hover:border-cyan-400/20 group transition-all flex flex-col justify-between"
                onClick={() => onSelectStock(stock.symbol)}
              >
                {/* Header */}
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StockAvatar symbol={stock.symbol} size="md" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base font-extrabold text-white tracking-tight truncate">{stock.symbol}</span>
                        <span className="badge-exchange text-[9px] shrink-0">{stock.exchange || 'NSE'}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium truncate block">{stock.name}</span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleRemoveStock(stock.symbol)}
                    className="p-1.5 rounded-lg border border-white/5 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 transition-colors"
                    title="Remove from Watchlist"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Price and Action Grid */}
                <div className="flex justify-between items-end mt-6">
                  <div>
                    <span className="text-[9px] text-slate-400 uppercase tracking-wider block font-semibold">Sim / Delayed</span>
                    <div className="text-xl font-black font-mono text-white tracking-tight mt-0.5">
                      {formatINR(stock.price)}
                    </div>
                    <span className={`text-[10px] font-bold flex items-center gap-0.5 mt-0.5 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {isUp ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                      <span>{isUp ? '+' : ''}{Number(stock.change ?? 0).toFixed(2)} ({isUp ? '+' : ''}{Number(stock.changePercent ?? 0).toFixed(2)}%)</span>
                    </span>
                  </div>

                  <div className="flex items-end gap-3">
                    <Sparkline positive={isUp} seed={stock.symbol?.length || 2} width={68} height={24} />
                    <button
                      onClick={() => onSelectStock(stock.symbol)}
                      className="px-4 py-2 bg-[#047857] hover:bg-[#065f46] text-white text-white-keep font-bold rounded-xl text-xs transition-colors uppercase tracking-wider"
                    >
                      Trade
                    </button>
                  </div>
                </div>
              </Card3D>
            );
          })}
        </div>
      )}

      {/* PRICE ALERTS MANAGER (Evaluated automatically on simulated/delayed price updates) */}
      <div className="glass-card rounded-2xl border border-white/10 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-bold text-white">Price Alerts ({alerts.length})</h2>
          </div>
          <span className="text-[10px] font-mono text-slate-400">Checked on simulated quotes</span>
        </div>

        <form onSubmit={handleCreateAlert} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            value={alertSymbol}
            onChange={(e) => setAlertSymbol(e.target.value.toUpperCase())}
            placeholder="Symbol (e.g. RELIANCE)"
            className="glass-input px-3 py-2 text-xs text-white font-mono uppercase"
          />
          <select
            value={alertCondition}
            onChange={(e) => setAlertCondition(e.target.value)}
            className="glass-input px-3 py-2 text-xs text-white bg-slate-950"
          >
            <option value="ABOVE">Rises Above (≥)</option>
            <option value="BELOW">Drops Below (≤)</option>
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={alertTarget}
            onChange={(e) => setAlertTarget(e.target.value)}
            placeholder="Target ₹"
            className="glass-input px-3 py-2 text-xs text-white font-mono"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold transition-colors"
          >
            + Add Alert
          </button>
        </form>

        {alerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No price alerts configured"
            description="Create an ABOVE or BELOW target price alert above and get instant toast notifications on simulated or delayed quote updates."
          />
        ) : (
          <div className="divide-y divide-white/5">
            {alerts.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 flex-wrap font-mono">
                  <span className="font-bold text-white">{a.symbol}</span>
                  <span className="text-slate-400">{a.condition === 'ABOVE' ? '≥' : '≤'}</span>
                  <span className="text-cyan-300 font-semibold">{formatINR(a.targetPrice)}</span>
                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${a.triggered ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    {a.triggered ? `TRIGGERED @ ${formatINR(a.triggeredPrice || a.targetPrice)}` : 'ACTIVE'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => removeAlert(a.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  title="Delete alert"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
};
