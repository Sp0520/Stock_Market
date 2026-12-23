import React, { useState, useEffect } from 'react';
import { Card3D } from '../common/Card3D.jsx';
import { fetchStocksDirectory, fetchMarketIndices, fetchWatchlist, addToWatchlist, removeFromWatchlist } from '../../services/api.js';
import { formatINR } from '../../utils/formatters.js';
import { Search, Eye, EyeOff, Activity, SlidersHorizontal, ArrowUpRight, ArrowDownRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useToast } from '../common/ToastProvider.jsx';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { SkeletonLoader } from '../common/SkeletonLoader.jsx';
import { EmptyState } from '../common/EmptyState.jsx';
import { StockAvatar } from '../common/StockAvatar.jsx';

const ALPHABET_FILTERS = ['ALL', '0-9', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
const SECTOR_FILTERS = ['ALL', 'IT', 'Banking', 'Pharma', 'Metals', 'Oil & Gas', 'Automobile', 'FMCG', 'Power', 'NSE Listed Equity', 'BSE Listed Equity'];
const SCREENER_PRESETS = [
  { id: 'ALL', label: 'All Stocks', apply: { sector: 'ALL', performance: 'ALL', exchange: 'ALL', letter: 'ALL' } },
  { id: 'GAINERS', label: '🚀 Top Gainers', apply: { sector: 'ALL', performance: 'GAINERS', exchange: 'ALL', letter: 'ALL' } },
  { id: 'LOSERS', label: '📉 Dip Buys / Losers', apply: { sector: 'ALL', performance: 'LOSERS', exchange: 'ALL', letter: 'ALL' } },
  { id: 'IT_LEADERS', label: '💻 IT Leaders', apply: { sector: 'IT', performance: 'ALL', exchange: 'ALL', letter: 'ALL' } },
  { id: 'BANKING', label: '🏦 Banking & Finance', apply: { sector: 'Banking', performance: 'ALL', exchange: 'ALL', letter: 'ALL' } },
  { id: 'PHARMA', label: '💊 Pharma & Health', apply: { sector: 'Pharma', performance: 'ALL', exchange: 'ALL', letter: 'ALL' } },
  { id: 'NSE_ONLY', label: 'NSE Mainboard', apply: { sector: 'ALL', performance: 'ALL', exchange: 'NSE', letter: 'ALL' } },
  { id: 'BSE_ONLY', label: 'BSE Listed', apply: { sector: 'ALL', performance: 'ALL', exchange: 'BSE', letter: 'ALL' } }
];

export const MarketView = ({ onSelectStock }) => {
  const toast = useToast();
  const marketStream = useMarketData();
  const [stocks, setStocks] = useState([]);
  const [indices, setIndices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [letterFilter, setLetterFilter] = useState('ALL');
  const [exchangeFilter, setExchangeFilter] = useState('ALL'); // ALL, NSE, BSE
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [performanceFilter, setPerformanceFilter] = useState('ALL'); // ALL, GAINERS, LOSERS
  const [page, setPage] = useState(1);
  const [totalMatches, setTotalMatches] = useState(0);
  const [masterTotal, setMasterTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [watchlistStatus, setWatchlistStatus] = useState({});
  const [activePreset, setActivePreset] = useState('ALL');

  const applyScreenerPreset = (preset) => {
    setActivePreset(preset.id);
    setSectorFilter(preset.apply.sector);
    setPerformanceFilter(preset.apply.performance);
    setExchangeFilter(preset.apply.exchange);
    setLetterFilter(preset.apply.letter);
    setPage(1);
  };

  // Debounce search query and reset to page 1 on filter changes
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchQuery);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Initial load: indices + watchlist
  useEffect(() => {
    const loadInitial = async () => {
      try {
        const indicesData = await fetchMarketIndices();
        setIndices(indicesData);

        const token = localStorage.getItem('authToken');
        if (token) {
          const wl = await fetchWatchlist();
          const wlMap = {};
          wl.forEach(item => {
            wlMap[item.symbol] = true;
          });
          setWatchlistStatus(wlMap);
        }
      } catch (err) {
        console.error("Failed loading market header data:", err);
      }
    };
    loadInitial();
  }, []);

  // Load A-Z stock directory page whenever filters/page change
  useEffect(() => {
    let active = true;
    const loadDirectory = async () => {
      try {
        setLoading(true);
        const dirRes = await fetchStocksDirectory({
          letter: letterFilter,
          q: debouncedQuery,
          exchange: exchangeFilter,
          sector: sectorFilter,
          performance: performanceFilter,
          page,
          limit: 24,
          enrich: true
        });
        if (!active) return;
        setStocks(dirRes.data || []);
        setTotalMatches(dirRes.total || 0);
        setMasterTotal(dirRes.masterTotal || dirRes.total || 0);
        setTotalPages(dirRes.totalPages || 1);
      } catch (err) {
        console.error("Failed loading market directory:", err);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadDirectory();
    return () => { active = false; };
  }, [letterFilter, debouncedQuery, exchangeFilter, sectorFilter, performanceFilter, page]);

  // Background poll for indices & cached prices on active page
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const [dirRes, indicesData] = await Promise.all([
          fetchStocksDirectory({
            letter: letterFilter,
            q: debouncedQuery,
            exchange: exchangeFilter,
            sector: sectorFilter,
            performance: performanceFilter,
            page,
            limit: 24,
            enrich: false
          }),
          fetchMarketIndices()
        ]);
        setStocks(dirRes.data || []);
        setIndices(indicesData);
      } catch (err) {
        // fail silently during background ticks
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [letterFilter, debouncedQuery, exchangeFilter, sectorFilter, performanceFilter, page]);

  const handleWatchlistToggle = async (e, symbol) => {
    e.stopPropagation(); // prevent card click triggers
    const token = localStorage.getItem('authToken');
    if (!token) {
      toast.warning("Please log in to manage your watchlist.");
      return;
    }

    try {
      if (watchlistStatus[symbol]) {
        await removeFromWatchlist(symbol);
        setWatchlistStatus(prev => ({ ...prev, [symbol]: false }));
      } else {
        await addToWatchlist(symbol);
        setWatchlistStatus(prev => ({ ...prev, [symbol]: true }));
      }
    } catch (err) {
      console.warn("Watchlist toggle failed:", err.message);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Indices Bar */}
      <div>
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-3 flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-cyan-400" />
          Indian Market Indices
        </h3>
        
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 overflow-x-auto pb-1">
          {(Array.isArray(marketStream.indices) && marketStream.indices.length > 0 ? marketStream.indices : indices).slice(0, 10).map((idx) => {
            const isPos = idx.change >= 0;
            return (
              <Card3D 
                key={idx.symbol}
                onClick={() => onSelectStock && onSelectStock(idx.symbol)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer ${
                  isPos 
                    ? 'border-emerald-500/10 hover:border-emerald-500/30 bg-slate-900/60' 
                    : 'border-rose-500/10 hover:border-rose-500/30 bg-slate-900/60'
                }`}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <span className="font-extrabold text-white text-xs tracking-tight">{idx.symbol}</span>
                    <span className="text-[8.5px] block text-slate-400 font-semibold uppercase">{idx.exchange}</span>
                  </div>
                  <span className={`text-[10px] font-bold py-0.5 px-1.5 rounded ${
                    isPos ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'
                  }`}>
                    {isPos ? '+' : ''}{Number(idx.changePercent ?? 0).toFixed(2)}%
                  </span>
                </div>
                
                <div className="mt-3 font-mono">
                  <div className="text-sm font-black text-white">{formatINR(idx.price)}</div>
                  <div className={`text-[9px] font-semibold flex items-center gap-0.5 ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isPos ? '▲' : '▼'} {isPos ? '+' : ''}{Number(idx.change ?? 0).toFixed(2)}
                  </div>
                </div>
              </Card3D>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-card p-5 space-y-4 bg-slate-950/20 border border-white/5 rounded-3xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              type="text"
              placeholder={`Search all ${masterTotal ? masterTotal.toLocaleString('en-IN') : 'A–Z'} Indian stocks...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full glass-input pl-10 py-2.5 text-xs text-white"
            />
          </div>

          {/* Filters summary count */}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            <span>
              Showing <strong className="text-white font-bold font-mono">{stocks.length}</strong> of{' '}
              <strong className="text-cyan-300 font-bold font-mono">{totalMatches.toLocaleString('en-IN')}</strong> stocks
              {masterTotal > 0 && <span className="text-slate-500"> ({masterTotal.toLocaleString('en-IN')} A–Z Directory)</span>}
            </span>
          </div>

        </div>

        {/* Screener Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pb-1">
          <span className="text-[10px] font-mono text-slate-400 uppercase mr-1">Screener:</span>
          {SCREENER_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyScreenerPreset(preset)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                activePreset === preset.id
                  ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-900/60 text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* A-Z Alphabet Directory Filter */}
        <div className="flex flex-wrap gap-1 bg-slate-950/70 p-1.5 rounded-2xl border border-white/5">
          {ALPHABET_FILTERS.map((char) => (
            <button
              key={char}
              onClick={() => {
                setLetterFilter(char);
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg font-mono font-bold text-[10px] transition-all ${
                letterFilter === char
                  ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
              }`}
            >
              {char}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 items-center text-xs">
          {/* Exchange Selector */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-white/5">
            {['ALL', 'NSE', 'BSE'].map(ex => (
              <button
                key={ex}
                onClick={() => { setExchangeFilter(ex); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg font-bold text-[10px] transition-all ${
                  exchangeFilter === ex 
                    ? 'bg-blue-600/30 text-cyan-300 border border-blue-500/40' 
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {ex}
              </button>
            ))}
          </div>

          {/* Performance Selector */}
          <div className="flex items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-white/5">
            {[
              { id: 'ALL', label: 'All Movers' },
              { id: 'GAINERS', label: 'Gainers ▲' },
              { id: 'LOSERS', label: 'Losers ▼' }
            ].map(perf => (
              <button
                key={perf.id}
                onClick={() => { setPerformanceFilter(perf.id); setPage(1); }}
                className={`px-3 py-1.5 rounded-lg font-bold text-[10px] transition-all ${
                  performanceFilter === perf.id 
                    ? 'bg-blue-600/30 text-cyan-300 border border-blue-500/40' 
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {perf.label}
              </button>
            ))}
          </div>

          {/* Sector Dropdown */}
          <div className="flex items-center gap-2 bg-slate-950/70 py-1 px-2.5 rounded-xl border border-white/5">
            <span className="text-slate-500 font-bold text-[10px] uppercase">Sector:</span>
            <select
              value={sectorFilter}
              onChange={(e) => { setSectorFilter(e.target.value); setPage(1); }}
              className="bg-transparent text-white font-bold text-[10px] outline-none cursor-pointer"
            >
              {SECTOR_FILTERS.map(sec => (
                <option key={sec} value={sec} className="bg-slate-950 text-white">
                  {sec === 'ALL' ? 'All Sectors' : sec}
                </option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* Stocks Grid */}
      {loading ? (
        <SkeletonLoader variant="cards" count={6} />
      ) : stocks.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching stocks found"
          description="Try clearing your search query or switching to the All Stocks screener preset."
          actionLabel="Reset Filters"
          onAction={() => applyScreenerPreset(SCREENER_PRESETS[0])}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
            {stocks.map((stock) => {
              const hasPrice = stock.price !== null && stock.price !== undefined && stock.price > 0;
              const isUp = (stock.change || 0) >= 0;
              const isWatchlisted = watchlistStatus[stock.symbol];
              
              // Calculate 52w high/low relative position percent
              const low = stock.fiftyTwoLow || (hasPrice ? stock.price * 0.8 : 0);
              const high = stock.fiftyTwoHigh || (hasPrice ? stock.price * 1.2 : 0);
              const range = high - low;
              const currentPositionPercent = hasPrice && range > 0 ? Math.min(100, Math.max(0, ((stock.price - low) / range) * 100)) : 50;

              const cleanDisp = stock.displaySymbol || stock.symbol.replace(/\.BO$/, '');

              return (
                <Card3D
                  key={`${stock.exchange || 'NSE'}-${stock.symbol}`}
                  onClick={() => onSelectStock(stock.symbol)}
                  className={`p-5 rounded-3xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isUp 
                      ? 'border-emerald-500/10 hover:border-emerald-400/40 bg-gradient-to-br from-slate-900/60 to-emerald-950/5' 
                      : 'border-rose-500/10 hover:border-rose-400/40 bg-gradient-to-br from-slate-900/60 to-rose-950/5'
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <StockAvatar symbol={cleanDisp} name={stock.name} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-white text-sm tracking-tight truncate">{cleanDisp}</span>
                            <span className="badge-exchange text-[9px] shrink-0">{stock.exchange || 'NSE'}</span>
                          </div>
                          <p className="text-[10px] text-slate-400 font-semibold truncate max-w-[170px] mt-0.5">{stock.name}</p>
                        </div>
                      </div>

                      <button
                        onClick={(e) => handleWatchlistToggle(e, stock.symbol)}
                        className={`p-2 rounded-xl border transition-all ${
                          isWatchlisted
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
                            : 'bg-slate-950/60 border-white/5 text-slate-400 hover:text-white hover:bg-white/5'
                        }`}
                        title={isWatchlisted ? "Remove from watchlist" : "Add to watchlist"}
                      >
                        {isWatchlisted ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="mt-3.5 flex justify-between items-baseline border-b border-white/5 pb-3">
                      <span className="text-slate-500 text-[10px] font-bold uppercase tracking-wider block">
                        {hasPrice ? 'Last Traded Price' : 'Live Quote'}
                      </span>
                      <div className="text-right font-mono">
                        {hasPrice ? (
                          <>
                            <div className="text-base font-black text-white">{formatINR(stock.price)}</div>
                            <div className={`text-[10px] font-extrabold flex items-center justify-end gap-0.5 ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isUp ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                              <span>{isUp ? '+' : ''}{(stock.changePercent || 0).toFixed(2)}%</span>
                            </div>
                          </>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                            Open Chart →
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 52-week High/Low Range bar */}
                    {hasPrice ? (
                      <div className="py-3.5 space-y-1.5">
                        <div className="flex justify-between text-[9px] text-slate-500 font-mono font-bold">
                          <span>52W L: {formatINR(low)}</span>
                          <span>52W H: {formatINR(high)}</span>
                        </div>
                        <div className="h-1 bg-slate-950 rounded-full overflow-hidden relative">
                          <div 
                            className={`h-full absolute left-0 top-0 transition-all duration-500 ${isUp ? 'bg-emerald-400' : 'bg-rose-400'}`}
                            style={{ width: `${currentPositionPercent}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="py-3.5 text-[10px] text-slate-400 font-medium">
                        {stock.industry || 'Mainboard Equity'} • Click to load live Candlestick & Area charts
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-[10px] font-mono border-t border-white/5 pt-3">
                    <div>
                      <span className="text-slate-500 block uppercase font-bold mb-0.5">{stock.isMasterEntry ? 'Series / Sector' : 'Market Cap'}</span>
                      <span className="text-white font-extrabold">{stock.isMasterEntry ? (stock.series || 'EQ') : stock.marketCap}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500 block uppercase font-bold mb-0.5">{stock.isMasterEntry ? 'Face Value' : 'P/E Ratio'}</span>
                      <span className="text-white font-extrabold">{stock.isMasterEntry ? (stock.faceValue || '₹10') : (stock.peRatio || '—')}</span>
                    </div>
                  </div>

                </Card3D>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-4 glass-card p-4 rounded-2xl border border-white/5 bg-slate-950/30">
              <div className="text-xs text-slate-400 font-mono">
                Page <strong className="text-white">{page}</strong> of <strong className="text-cyan-300">{totalPages}</strong>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed hover:border-cyan-400/40 flex items-center gap-1 transition-all"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed hover:border-cyan-400/40 flex items-center gap-1 transition-all"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

    </div>
  );
};
