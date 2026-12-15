import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  Wallet,
  TrendingUp,
  TrendingDown,
  LogOut,
} from 'lucide-react';
import { formatINR } from '../../utils/formatters.js';
import { searchStocks, fetchMarketIndices } from '../../services/api.js';

const NON_STOCK_SEARCH_ITEMS = [
  { type: 'IPO', symbol: 'NTPCGREEN', name: 'NTPC Green Energy IPO', price: 108.0, change: 13.0, exchange: 'IPO' },
  { type: 'MF', symbol: 'PPFAS', name: 'Parag Parikh Flexi Cap Fund', price: 88.25, change: 0.62, exchange: 'AMFI' },
  { type: 'MF', symbol: 'SBI-NIFTY', name: 'SBI Nifty 50 Index Fund', price: 218.45, change: 0.54, exchange: 'AMFI' },
];

const PRIMARY_NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'markets', label: 'Markets' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'fno', label: 'F&O' },
  { id: 'wallet', label: 'Wallet & Broker' },
  { id: 'portfolio', label: 'Portfolio' },
  { id: 'orders', label: 'Orders' },
];

const BASE_MORE_NAV_ITEMS = [
  { id: 'ipo', label: 'IPO' },
  { id: 'mutual-funds', label: 'Mutual Funds' },
  { id: 'sip', label: 'SIP' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'calculators', label: 'Calculators' },
  { id: 'news', label: 'News' },
];

export const FinanceHubNavbar = ({
  activeTab,
  setActiveTab,
  onSelectStock,
  availableBalance,
  currentUser,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [stockSearchResults, setStockSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [liveIndices, setLiveIndices] = useState([]);

  const searchInputRef = useRef(null);
  const desktopSearchRef = useRef(null);
  const moreMenuRef = useRef(null);

  // Live ticker strip polling for indices across all pages
  useEffect(() => {
    let active = true;
    const loadIndices = async () => {
      try {
        const res = await fetchMarketIndices();
        if (active && Array.isArray(res)) {
          setLiveIndices(res.slice(0, 6));
        }
      } catch {
        // Silent fallback on transient ticker refresh errors
      }
    };
    loadIndices();
    const timer = setInterval(loadIndices, 20000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  // Keyboard shortcuts (Ctrl/Cmd+K or '/' focuses search, Escape closes overlays)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || e.target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (!isTyping && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setShowDropdown(false);
        setMoreOpen(false);
        setMobileMenuOpen(false);
      }
    };

    const handleClickOutside = (e) => {
      if (desktopSearchRef.current && !desktopSearchRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Debounced search across all 7,948+ NSE & BSE listed equities
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setStockSearchResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchStocks(q);
        if (!active) return;
        setStockSearchResults(
          (res || []).slice(0, 12).map((s) => ({
            type: 'STOCK',
            symbol: s.symbol,
            displaySymbol: s.displaySymbol,
            name: s.name,
            price: s.price,
            change: s.changePercent || 0,
            exchange: s.exchange || 'NSE',
          }))
        );
      } catch {
        if (active) setStockSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    setShowDropdown(val.trim().length > 0);
  };

  const handleNavClick = (tabId) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    setMoreOpen(false);
  };

  const handleSelectSearchItem = (item) => {
    if (item.type === 'STOCK') {
      onSelectStock(item.symbol);
      setActiveTab('stocks');
    } else if (item.type === 'IPO') {
      setActiveTab('ipo');
    } else {
      setActiveTab('mutual-funds');
    }
    setShowDropdown(false);
    setSearchQuery('');
    setMobileMenuOpen(false);
  };

  const moreNavItems = BASE_MORE_NAV_ITEMS;
  const allNavItems = [...PRIMARY_NAV_ITEMS, ...moreNavItems];

  const matchingNonStocks = NON_STOCK_SEARCH_ITEMS.filter(
    (s) =>
      s.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const combinedResults = [...stockSearchResults, ...matchingNonStocks];
  const isMoreTabActive = moreNavItems.some((item) => item.id === activeTab);

  const renderSearchResults = (maxHeightClass) => (
    <div
      className={`glass-panel border border-cyan-500/30 rounded-2xl p-2 shadow-2xl overflow-y-auto ${maxHeightClass}`}
    >
      {searching && combinedResults.length === 0 ? (
        <div className="p-3 text-center text-[11px] text-slate-400 font-mono">
          Searching NSE/BSE A–Z directory...
        </div>
      ) : combinedResults.length === 0 ? (
        <div className="p-3 text-center text-[11px] text-slate-400">
          No matching stocks or funds found.
        </div>
      ) : (
        combinedResults.map((item) => {
          const hasPrice = item.price !== null && item.price !== undefined && item.price > 0;
          const isUp = (item.change || 0) >= 0;
          const cleanDisp = item.displaySymbol || item.symbol.replace(/\.BO$/, '');
          return (
            <div
              key={`${item.type}-${item.exchange}-${item.symbol}`}
              onClick={() => handleSelectSearchItem(item)}
              className="flex items-center justify-between p-2.5 hover:bg-white/5 rounded-xl cursor-pointer transition-colors"
            >
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-xs">{cleanDisp}</span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/5 text-slate-300 border border-white/10">
                    {item.exchange}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate max-w-[200px]">{item.name}</p>
              </div>
              <div className="text-right font-mono shrink-0">
                {hasPrice ? (
                  <>
                    <div className="text-xs font-semibold text-white">{formatINR(item.price)}</div>
                    <div className={`text-[10px] font-semibold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {isUp ? '+' : ''}
                      {Number(item.change || 0).toFixed(2)}%
                    </div>
                  </>
                ) : (
                  <span className="text-[10px] font-bold text-cyan-400">Open →</span>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-50 glass-panel border-b border-white/10">
      <div className="px-3 sm:px-4 md:px-6 py-2.5 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Logo */}
        <div
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2 cursor-pointer group flex-shrink-0"
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 via-cyan-500 to-emerald-400 flex items-center justify-center text-black font-black text-sm shadow-md shadow-cyan-500/20 group-hover:scale-105 transition-transform">
            F
          </div>
          <span className="brand-font text-base sm:text-lg md:text-xl font-black text-white tracking-tight">
            Fin<span className="text-cyan-400">Nexa</span>
          </span>
        </div>

        {/* Search Bar (Desktop & Tablet) */}
        <div ref={desktopSearchRef} className="relative flex-1 max-w-xs md:max-w-sm lg:max-w-md hidden sm:block">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search All 7,900+ NSE/BSE Stocks..."
              value={searchQuery}
              onChange={handleSearchChange}
              onFocus={() => searchQuery.trim() && setShowDropdown(true)}
              className="w-full bg-slate-900/90 border border-white/10 rounded-xl pl-9 pr-14 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9px] font-mono text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              Ctrl K
            </span>
          </div>

          {showDropdown && (
            <div className="absolute left-0 right-0 top-full mt-2 z-50">
              {renderSearchResults('max-h-80')}
            </div>
          )}
        </div>

        {/* Navigation Links (Laptop & Desktop: 7 Core Tabs + More Menu) */}
        <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs font-bold text-slate-300">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => handleNavClick(item.id)}
              className={`transition-colors py-1 relative whitespace-nowrap ${
                activeTab === item.id ? 'text-white font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
              {activeTab === item.id && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-cyan-400 rounded-full shadow-[0_0_8px_#00d4ff]" />
              )}
            </button>
          ))}

          {/* More Menu */}
          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((o) => !o)}
              className={`flex items-center gap-1 py-1 transition-colors whitespace-nowrap ${
                isMoreTabActive || moreOpen ? 'text-cyan-300 font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              More
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
            </button>

            {moreOpen && (
              <div className="absolute right-0 top-full mt-2 w-48 glass-panel border border-white/15 rounded-2xl p-1.5 shadow-2xl z-50">
                {moreNavItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs font-semibold transition-colors ${
                      activeTab === item.id
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* Right Section: Wallet, Notification, User & Mobile Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Quick Search trigger on tiny phones */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="sm:hidden p-1.5 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300"
            aria-label="Search stocks"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Available Balance Pill -> Wallet & Broker */}
          <div
            onClick={() => handleNavClick('wallet')}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-slate-900/80 border border-white/10 hover:border-emerald-500/30 cursor-pointer transition-colors"
            title="Open Wallet & Live Broker"
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <div className="flex flex-col text-right">
              <span className="hidden sm:inline text-[9px] text-slate-400 uppercase font-mono leading-none">
                Wallet
              </span>
              <span className="text-[11px] sm:text-xs font-bold font-mono text-emerald-400 leading-tight whitespace-nowrap">
                {formatINR(availableBalance)}
              </span>
            </div>
          </div>

          <button
            onClick={() => handleNavClick('news')}
            className="p-1.5 sm:p-2 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 relative"
            title="Market News"
          >
            <Bell className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
          </button>

          {/* User Profile Avatar */}
          <div
            onClick={() => handleNavClick('profile')}
            className="flex items-center gap-2 cursor-pointer"
            title="Profile & KYC"
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-tr from-cyan-400 to-emerald-400 border border-white/20 flex items-center justify-center text-black font-extrabold text-xs shadow-md">
              {currentUser ? currentUser.firstname?.[0] || 'U' : 'IN'}
            </div>
          </div>

          {currentUser && onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-[11px] font-bold transition-colors"
              title="Log out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Logout</span>
            </button>
          )}

          {/* Mobile / Tablet Hamburger Toggle Button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-1.5 sm:p-2 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Live Multi-Device Index Ticker Strip */}
      {liveIndices.length > 0 && (
        <div className="border-t border-white/5 bg-slate-950/75 px-3 sm:px-6 py-1.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-4 sm:gap-6 min-w-max text-[11px] font-mono">
            {liveIndices.map((idx) => {
              const isUp = (idx.changePercent || 0) >= 0;
              return (
                <button
                  key={idx.symbol}
                  type="button"
                  onClick={() => {
                    onSelectStock(idx.symbol);
                    setActiveTab('stocks');
                  }}
                  className="flex items-center gap-1.5 hover:bg-white/5 px-1.5 py-0.5 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span className="text-slate-300 font-bold">{idx.name}</span>
                  <span className="text-white font-semibold">
                    {Number(idx.price || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 font-bold ${
                      isUp ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {isUp ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                    {isUp ? '+' : ''}
                    {Number(idx.changePercent || 0).toFixed(2)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MOBILE / TABLET SLIDE-OUT DRAWER */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-x-0 top-[53px] sm:top-[57px] bottom-0 bg-[#05070D]/95 backdrop-blur-2xl border-t border-white/10 z-50 p-4 sm:p-6 pb-24 overflow-y-auto space-y-4 sm:space-y-6 animate-in slide-in-from-top-4 duration-200">
          {/* Mobile Search */}
          <div className="sm:hidden">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search All 7,900+ NSE/BSE Stocks, IPOs..."
                value={searchQuery}
                onChange={handleSearchChange}
                className="w-full bg-slate-900 border border-white/10 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {showDropdown && <div className="mt-2">{renderSearchResults('max-h-60')}</div>}
          </div>

          {/* Navigation Links Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-bold">
            {allNavItems.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`p-3 sm:p-3.5 rounded-xl text-left transition-all flex items-center justify-between ${
                  activeTab === item.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'bg-slate-900/60 text-slate-300 hover:text-white border border-white/5'
                }`}
              >
                <span>{item.label}</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
              </button>
            ))}
          </div>

          {/* Quick Account Info */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900 border border-white/10 space-y-2 font-mono text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Available Wallet:</span>
              <span className="text-emerald-400 font-bold">{formatINR(availableBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">KYC Status:</span>
              <span className="text-cyan-400 font-bold">VERIFIED</span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
