import React, { useState, useEffect } from 'react';
import {
  Activity, Layers, TrendingUp, TrendingDown, ShieldCheck,
  RefreshCw, X, Zap, ArrowUpRight, ArrowDownRight, Sliders, Search
} from 'lucide-react';
import {
  fetchFnoUnderlyings,
  fetchFnoChain,
  estimateFnoOrder,
  fetchFnoPositions,
  placeFnoOrder,
  searchStocks
} from '../../services/api.js';
import { formatINR } from '../../utils/formatters.js';
import { PayoffChart } from './PayoffChart.jsx';
import { StrategyBuilder } from './StrategyBuilder.jsx';

const formatOiLakhs = (oi) => {
  if (!oi && oi !== 0) return '0';
  if (oi >= 10000000) return `${(oi / 10000000).toFixed(2)} Cr`;
  if (oi >= 100000) return `${(oi / 100000).toFixed(2)} L`;
  return oi.toLocaleString('en-IN');
};

export const FnoView = ({ onOrderExecuted }) => {
  const [underlyings, setUnderlyings] = useState([]);
  const [selectedSymbol, setSelectedSymbol] = useState('NIFTY 50');
  const [selectedExpiry, setSelectedExpiry] = useState('');
  const [chainData, setChainData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState('CHAIN'); // CHAIN, FUTURES, POSITIONS
  const [showGreeks, setShowGreeks] = useState(false);

  // Search all 7,948 NSE/BSE stocks for F&O
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  // Positions & Orders
  const [positions, setPositions] = useState([]);
  const [fnoOrders, setFnoOrders] = useState([]);
  const [walletBalance, setWalletBalance] = useState(125000);

  // Order Ticket Modal
  const [ticket, setTicket] = useState(null); // { instrumentType, optionType, strike, expiry, side, lots, lotSize, price, greeks }
  const [ticketLots, setTicketLots] = useState(1);
  const [ticketSide, setTicketSide] = useState('BUY');
  const [estimate, setEstimate] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderNotice, setOrderNotice] = useState(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchStocks(q);
        if (active) setSearchResults(res || []);
      } catch (err) {
        if (active) setSearchResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const loadUnderlyingsAndPositions = async () => {
    try {
      const [uList, posRes] = await Promise.all([
        fetchFnoUnderlyings(),
        fetchFnoPositions()
      ]);
      setUnderlyings(uList || []);
      if (posRes) {
        setPositions(posRes.positions || []);
        setFnoOrders(posRes.orders || []);
        if (posRes.availableBalance !== undefined) setWalletBalance(posRes.availableBalance);
      }
    } catch (err) {
      console.warn('F&O startup error:', err.message);
    }
  };

  const loadChain = async (sym, exp = '', silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await fetchFnoChain(sym, exp);
      setChainData(data);
      if (!exp && data?.selectedExpiry) {
        setSelectedExpiry(data.selectedExpiry);
      }
    } catch (err) {
      console.error('Failed loading option chain:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadUnderlyingsAndPositions();
  }, []);

  useEffect(() => {
    setSelectedExpiry('');
    loadChain(selectedSymbol, '', false);
  }, [selectedSymbol]);

  useEffect(() => {
    if (selectedExpiry) {
      loadChain(selectedSymbol, selectedExpiry, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExpiry]);

  // Live refresh every 6 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      loadChain(selectedSymbol, selectedExpiry, true);
      fetchFnoPositions().then(posRes => {
        if (posRes) {
          setPositions(posRes.positions || []);
          setFnoOrders(posRes.orders || []);
          if (posRes.availableBalance !== undefined) setWalletBalance(posRes.availableBalance);
        }
      }).catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [selectedSymbol, selectedExpiry]);

  // Re-estimate charges whenever ticket changes
  useEffect(() => {
    if (!ticket) return;
    let active = true;
    estimateFnoOrder({
      instrumentType: ticket.instrumentType,
      side: ticketSide,
      lots: ticketLots,
      lotSize: ticket.lotSize,
      price: ticket.price
    }).then(est => {
      if (active) setEstimate(est);
    });
    return () => { active = false; };
  }, [ticket, ticketLots, ticketSide]);

  const openOptionTicket = (row, optionType, side = 'BUY') => {
    const leg = optionType === 'CE' ? row.ce : row.pe;
    setTicket({
      underlying: chainData.symbol,
      instrumentType: 'OPT',
      optionType,
      strike: row.strike,
      expiry: chainData.selectedExpiry,
      lotSize: chainData.lotSize,
      price: leg.ltp,
      greeks: leg
    });
    setTicketSide(side);
    setTicketLots(1);
    setOrderNotice(null);
  };

  const openFuturesTicket = (fut, side = 'BUY') => {
    setTicket({
      underlying: chainData.symbol,
      instrumentType: 'FUT',
      optionType: 'FUT',
      strike: 0,
      expiry: fut.expiry,
      lotSize: fut.lotSize,
      price: fut.price,
      contractLabel: fut.contractLabel
    });
    setTicketSide(side);
    setTicketLots(1);
    setOrderNotice(null);
  };

  const handleSquareOff = async (pos) => {
    const oppSide = pos.side === 'BUY' ? 'SELL' : 'BUY';
    try {
      setSubmitting(true);
      const res = await placeFnoOrder({
        underlying: pos.underlying,
        instrumentType: pos.instrumentType,
        optionType: pos.optionType,
        strike: pos.strike,
        expiry: pos.expiry,
        side: oppSide,
        lots: pos.lots,
        lotSize: pos.lotSize,
        price: pos.currentLtp
      });
      setOrderNotice({ type: 'success', text: res.message });
      await loadUnderlyingsAndPositions();
      if (onOrderExecuted) onOrderExecuted();
    } catch (err) {
      setOrderNotice({ type: 'error', text: err.message || 'Square off failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    if (!ticket) return;
    try {
      setSubmitting(true);
      const res = await placeFnoOrder({
        underlying: ticket.underlying,
        instrumentType: ticket.instrumentType,
        optionType: ticket.optionType,
        strike: ticket.strike,
        expiry: ticket.expiry,
        side: ticketSide,
        lots: ticketLots,
        lotSize: ticket.lotSize,
        price: ticket.price
      });
      setOrderNotice({ type: 'success', text: res.message });
      setTicket(null);
      await loadUnderlyingsAndPositions();
      if (onOrderExecuted) onOrderExecuted();
    } catch (err) {
      setOrderNotice({ type: 'error', text: err.message || 'F&O order failed' });
    } finally {
      setSubmitting(false);
    }
  };

  // Payoff summary helper for Order Ticket
  const getPayoffSummary = () => {
    if (!ticket) return null;
    const qty = ticketLots * ticket.lotSize;
    const premiumCost = ticket.price * qty;

    if (ticket.instrumentType === 'FUT') {
      return {
        breakeven: `₹${ticket.price.toLocaleString('en-IN')}`,
        maxProfit: 'Unlimited',
        maxLoss: 'Unlimited (MTM)'
      };
    }

    if (ticket.optionType === 'CE') {
      const be = (ticket.strike + ticket.price).toFixed(2);
      return ticketSide === 'BUY'
        ? { breakeven: `₹${be}`, maxProfit: 'Unlimited', maxLoss: formatINR(premiumCost) }
        : { breakeven: `₹${be}`, maxProfit: formatINR(premiumCost), maxLoss: 'Unlimited' };
    } else {
      const be = Math.max(0, ticket.strike - ticket.price).toFixed(2);
      return ticketSide === 'BUY'
        ? { breakeven: `₹${be}`, maxProfit: formatINR(Math.max(0, ticket.strike - ticket.price) * qty), maxLoss: formatINR(premiumCost) }
        : { breakeven: `₹${be}`, maxProfit: formatINR(premiumCost), maxLoss: formatINR(Math.max(0, ticket.strike - ticket.price) * qty) };
    }
  };

  const payoff = getPayoffSummary();
  const maxOiInChain = chainData?.chain
    ? Math.max(1, ...chainData.chain.map(r => Math.max(r.ce.oi, r.pe.oi)))
    : 1;
  const totalMtmPnl = positions.reduce((acc, p) => acc + (p.pnl || 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">

      {/* Header & Underlying Switcher */}
      <div className="glass-card p-5 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono">
                NSE & BSE DERIVATIVES
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Margin Wallet: <strong className="text-emerald-400">{formatINR(walletBalance)}</strong>
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-black text-white mt-1.5 tracking-tight">
              Futures &amp; Options <span className="text-cyan-400">(F&amp;O) Terminal</span>
            </h1>
          </div>

          <div className="flex items-center gap-2 bg-slate-900/80 p-1 rounded-2xl border border-white/10">
            {[
              { id: 'CHAIN', label: 'Option Chain' },
              { id: 'FUTURES', label: 'Futures' },
              { id: 'POSITIONS', label: `Positions (${positions.length})` }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeSubTab === tab.id
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search Any NSE / BSE Stock for F&O */}
        <div className="relative max-w-xl">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search any of 7,948 NSE/BSE stocks for F&O (e.g. ZOMATO, ZYDUSLIFE, ANDHRAPET)..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowSearchDropdown(e.target.value.trim().length > 0);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) setShowSearchDropdown(true);
              }}
              className="w-full glass-input pl-10 pr-8 py-2.5 text-xs text-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowSearchDropdown(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {showSearchDropdown && (
            <div className="absolute left-0 right-0 top-full mt-2 glass-panel border border-cyan-500/30 rounded-2xl p-2 shadow-2xl z-40 max-h-72 overflow-y-auto">
              {searching && searchResults.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-slate-400 font-mono">Searching all NSE &amp; BSE equities...</div>
              ) : searchResults.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-slate-400">No matching NSE/BSE equity found.</div>
              ) : (
                searchResults.map((item) => {
                  const cleanDisp = item.displaySymbol || item.symbol.replace(/\.BO$/, '');
                  const hasPrice = item.price !== null && item.price !== undefined && item.price > 0;
                  return (
                    <div
                      key={`${item.exchange || 'NSE'}-${item.symbol}`}
                      onClick={() => {
                        setSelectedSymbol(item.symbol);
                        setSearchQuery('');
                        setShowSearchDropdown(false);
                      }}
                      className="flex items-center justify-between p-2.5 hover:bg-white/5 rounded-xl cursor-pointer transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-xs">{cleanDisp}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/5 text-slate-300 border border-white/10">
                            {item.exchange || 'NSE'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{item.name}</p>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        {hasPrice ? (
                          <span className="text-xs font-bold text-white">{formatINR(item.price)}</span>
                        ) : (
                          <span className="text-[10px] font-bold text-cyan-400">Load F&amp;O →</span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Underlying Quick Selector */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {!underlyings.some(u => u.symbol === selectedSymbol) && chainData && (
            <button
              key={chainData.symbol}
              onClick={() => setSelectedSymbol(chainData.symbol)}
              className="px-3.5 py-2 rounded-xl border text-left shrink-0 transition-all font-mono bg-slate-900 border-cyan-400 shadow-md shadow-cyan-500/10"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-white">{chainData.displaySymbol || chainData.symbol}</span>
                <span className="text-[9px] text-cyan-300">{chainData.exchange} • Lot {chainData.lotSize}</span>
              </div>
              <div className="text-[11px] font-bold text-cyan-300 mt-0.5">
                ₹{Number(chainData.spotPrice || 0).toLocaleString('en-IN')}
              </div>
            </button>
          )}
          {underlyings.map(u => {
            const active = selectedSymbol === u.symbol;
            return (
              <button
                key={u.symbol}
                onClick={() => setSelectedSymbol(u.symbol)}
                className={`px-3.5 py-2 rounded-xl border text-left shrink-0 transition-all font-mono ${
                  active
                    ? 'bg-slate-900 border-cyan-400 shadow-md shadow-cyan-500/10'
                    : 'bg-slate-950/60 border-white/5 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">{u.symbol}</span>
                  <span className="text-[9px] text-slate-400">Lot {u.lotSize}</span>
                </div>
                <div className="text-[11px] font-bold text-cyan-300 mt-0.5">
                  ₹{Number(u.spotPrice || 0).toLocaleString('en-IN')}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Execution Notice Banner */}
      {orderNotice && (
        <div className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between ${
          orderNotice.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
        }`}>
          <span>{orderNotice.text}</span>
          <button onClick={() => setOrderNotice(null)} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Spot & Analytics Strip */}
      {chainData && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">
              {chainData.displaySymbol || chainData.symbol} ({chainData.exchange}) Spot
            </span>
            <span className="text-base font-black text-white">{formatINR(chainData.spotPrice)}</span>
          </div>
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">ATM Strike</span>
            <span className="text-base font-black text-cyan-400">₹{chainData.atmStrike.toLocaleString('en-IN')}</span>
          </div>
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">Lot Size</span>
            <span className="text-base font-black text-white">{chainData.lotSize} Qty</span>
          </div>
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">PCR (OI)</span>
            <span className={`text-base font-black ${chainData.pcr >= 1 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {Number(chainData?.pcr ?? 0).toFixed(2)} {Number(chainData?.pcr ?? 0) >= 1.1 ? '• Bullish' : Number(chainData?.pcr ?? 0) <= 0.8 ? '• Bearish' : '• Neutral'}
            </span>
          </div>
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">Max Pain</span>
            <span className="text-base font-black text-purple-300">₹{chainData.maxPain.toLocaleString('en-IN')}</span>
          </div>
          <div className="glass-card p-3.5 rounded-2xl border border-white/10">
            <span className="text-[10px] text-slate-400 block font-bold uppercase">Days to Expiry</span>
            <span className="text-base font-black text-white">{chainData.daysToExpiry}d ({chainData.selectedExpiry})</span>
          </div>
        </div>
      )}

      {/* SUB-TAB 1: OPTION CHAIN */}
      {activeSubTab === 'CHAIN' && (
        <div className="glass-card p-5 rounded-3xl border border-white/10 space-y-4 bg-slate-950/30">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Expiry:</span>
              {(chainData?.expiries || []).map(exp => (
                <button
                  key={exp.label}
                  onClick={() => setSelectedExpiry(exp.label)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold transition-all ${
                    chainData?.selectedExpiry === exp.label
                      ? 'bg-blue-600/30 text-cyan-300 border border-blue-500/40'
                      : 'bg-slate-900/70 text-slate-400 border border-white/5 hover:text-white'
                  }`}
                >
                  {exp.label} <span className="text-[9px] opacity-70">({exp.kind === 'WEEKLY' ? 'W' : 'M'})</span>
                </button>
              ))}
            </div>

            <button
              onClick={() => setShowGreeks(g => !g)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all flex items-center gap-1.5 ${
                showGreeks
                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                  : 'bg-slate-900/70 text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> {showGreeks ? 'Hide Greeks' : 'Show Greeks'}
            </button>
          </div>

          {loading || !chainData ? (
            <div className="flex justify-center py-16">
              <div className="w-10 h-10 border-4 border-cyan-500/30 border-t-cyan-400 rounded-full animate-spin" />
            </div>
          ) : (
            <>
            <div className="sm:hidden flex items-center justify-between text-[10px] text-slate-400 font-mono pb-1">
              <span>← Swipe table for OI & Greeks →</span>
              <span className="text-cyan-400">Tap B / S to trade</span>
            </div>
            <div className="overflow-x-auto no-scrollbar rounded-2xl border border-white/5">
              <table className="w-full text-[11px] font-mono border-collapse">
                <thead>
                  <tr className="text-slate-400 uppercase text-[9.5px] border-b border-white/10 bg-slate-950/60">
                    <th className="py-2.5 px-2 text-right">Call OI</th>
                    <th className="py-2.5 px-2 text-right hidden sm:table-cell">Chg OI</th>
                    <th className="py-2.5 px-2 text-right hidden md:table-cell">IV %</th>
                    {showGreeks && <th className="py-2.5 px-2 text-right">Δ / Θ</th>}
                    <th className="py-2.5 px-2 text-right text-emerald-400">Call LTP</th>
                    <th className="py-2.5 px-3 text-center bg-slate-900 text-cyan-300 font-black min-w-[82px] border-x border-white/10">Strike</th>
                    <th className="py-2.5 px-2 text-left text-rose-400">Put LTP</th>
                    {showGreeks && <th className="py-2.5 px-2 text-left">Δ / Θ</th>}
                    <th className="py-2.5 px-2 text-left hidden md:table-cell">IV %</th>
                    <th className="py-2.5 px-2 text-left hidden sm:table-cell">Chg OI</th>
                    <th className="py-2.5 px-2 text-left">Put OI</th>
                  </tr>
                </thead>
                <tbody>
                  {chainData.chain.map(row => {
                    const ceOiPct = Math.min(100, (row.ce.oi / maxOiInChain) * 100);
                    const peOiPct = Math.min(100, (row.pe.oi / maxOiInChain) * 100);
                    return (
                      <tr
                        key={row.strike}
                        className={`border-b border-white/5 transition-colors ${
                          row.isAtm
                            ? 'bg-cyan-500/10 border-y border-cyan-500/40'
                            : 'hover:bg-white/5'
                        }`}
                      >
                        {/* CALL OI */}
                        <td className={`py-2 px-2 text-right relative ${row.ce.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          <div
                            className="absolute right-0 top-1 bottom-1 bg-emerald-500/15 pointer-events-none"
                            style={{ width: `${ceOiPct}%` }}
                          />
                          <span className="relative z-10 text-slate-200">{formatOiLakhs(row.ce.oi)}</span>
                        </td>
                        <td className={`py-2 px-2 text-right hidden sm:table-cell ${row.ce.inTheMoney ? 'bg-amber-500/5' : ''} ${row.ce.chgOi >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {row.ce.chgOi >= 0 ? '+' : ''}{formatOiLakhs(row.ce.chgOi)}
                        </td>
                        <td className={`py-2 px-2 text-right hidden md:table-cell text-slate-400 ${row.ce.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          {row.ce.iv}%
                        </td>
                        {showGreeks && (
                          <td className="py-2 px-2 text-right text-[10px] text-purple-300">
                            {row.ce.delta} / {row.ce.theta}
                          </td>
                        )}
                        {/* CALL LTP + Quick B/S */}
                        <td className={`py-2 px-2 text-right ${row.ce.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <button
                              onClick={() => openOptionTicket(row, 'CE', 'BUY')}
                              className="px-2 py-1 sm:px-1.5 sm:py-0.5 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/40 text-[10px] sm:text-[9px] font-bold"
                              title="Buy Call"
                            >
                              B
                            </button>
                            <button
                              onClick={() => openOptionTicket(row, 'CE', 'SELL')}
                              className="px-2 py-1 sm:px-1.5 sm:py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/40 text-[10px] sm:text-[9px] font-bold"
                              title="Sell Call"
                            >
                              S
                            </button>
                            <button
                              onClick={() => openOptionTicket(row, 'CE', 'BUY')}
                              className="font-black text-white hover:text-cyan-300 min-w-[54px] text-right"
                            >
                              ₹{Number(row?.ce?.ltp ?? 0).toFixed(2)}
                            </button>
                          </div>
                        </td>

                        {/* STRIKE */}
                        <td className={`py-2 px-3 text-center font-black border-x border-white/10 ${
                          row.isAtm ? 'bg-cyan-500/25 text-cyan-200' : 'bg-slate-900/90 text-white'
                        }`}>
                          <div>{row.strike.toLocaleString('en-IN')}</div>
                          {row.isAtm && <span className="text-[8px] text-cyan-300 block tracking-widest">ATM</span>}
                        </td>

                        {/* PUT LTP + Quick B/S */}
                        <td className={`py-2 px-2 text-left ${row.pe.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openOptionTicket(row, 'PE', 'BUY')}
                              className="font-black text-white hover:text-cyan-300 min-w-[54px] text-left"
                            >
                              ₹{Number(row?.pe?.ltp ?? 0).toFixed(2)}
                            </button>
                            <button
                              onClick={() => openOptionTicket(row, 'PE', 'BUY')}
                              className="px-2 py-1 sm:px-1.5 sm:py-0.5 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/40 text-[10px] sm:text-[9px] font-bold"
                              title="Buy Put"
                            >
                              B
                            </button>
                            <button
                              onClick={() => openOptionTicket(row, 'PE', 'SELL')}
                              className="px-2 py-1 sm:px-1.5 sm:py-0.5 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/40 text-[10px] sm:text-[9px] font-bold"
                              title="Sell Put"
                            >
                              S
                            </button>
                          </div>
                        </td>
                        {showGreeks && (
                          <td className="py-2 px-2 text-left text-[10px] text-purple-300">
                            {row.pe.delta} / {row.pe.theta}
                          </td>
                        )}
                        <td className={`py-2 px-2 text-left hidden md:table-cell text-slate-400 ${row.pe.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          {row.pe.iv}%
                        </td>
                        <td className={`py-2 px-2 text-left hidden sm:table-cell ${row.pe.inTheMoney ? 'bg-amber-500/5' : ''} ${row.pe.chgOi >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {row.pe.chgOi >= 0 ? '+' : ''}{formatOiLakhs(row.pe.chgOi)}
                        </td>
                        {/* PUT OI */}
                        <td className={`py-2 px-2 text-left relative ${row.pe.inTheMoney ? 'bg-amber-500/5' : ''}`}>
                          <div
                            className="absolute left-0 top-1 bottom-1 bg-rose-500/15 pointer-events-none"
                            style={{ width: `${peOiPct}%` }}
                          />
                          <span className="relative z-10 text-slate-200">{formatOiLakhs(row.pe.oi)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 2: FUTURES CONTRACTS */}
      {activeSubTab === 'FUTURES' && chainData && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {chainData.futures.map(fut => (
            <div key={fut.expiry} className="glass-card p-5 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
                    {fut.seriesTag}
                  </span>
                  <h3 className="text-sm font-black text-white mt-2">{fut.contractLabel}</h3>
                  <span className="text-[10px] text-slate-400 font-mono">Expiry: {fut.expiry} ({fut.daysToExpiry}d)</span>
                </div>
                <div className="text-right font-mono">
                  <div className="text-lg font-black text-white">{formatINR(fut.price)}</div>
                  <span className={`text-[10px] font-bold ${fut.basis >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    Basis: {fut.basis >= 0 ? '+' : ''}{fut.basis} ({fut.basisPct}%)
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-[11px] font-mono bg-slate-950/70 p-3.5 rounded-2xl border border-white/5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Lot Size</span>
                  <span className="text-white font-bold">{fut.lotSize} Qty</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Contract Value</span>
                  <span className="text-white font-bold">{formatINR(fut.contractValue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Est. Margin (1 Lot)</span>
                  <span className="text-cyan-300 font-bold">{formatINR(fut.marginRequired)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Open Interest</span>
                  <span className="text-slate-200 font-bold">{formatOiLakhs(fut.oi)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => openFuturesTicket(fut, 'BUY')}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider transition-all"
                >
                  Buy Long
                </button>
                <button
                  onClick={() => openFuturesTicket(fut, 'SELL')}
                  className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold uppercase tracking-wider transition-all"
                >
                  Sell Short
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 3: POSITIONS & F&O ORDER BOOK */}
      {activeSubTab === 'POSITIONS' && (
        <div className="space-y-6">
          <div className="glass-card p-5 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-sm font-black text-white">Open F&amp;O Positions</h3>
              <div className="text-xs font-mono">
                Total MTM P&amp;L:{' '}
                <strong className={totalMtmPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {totalMtmPnl >= 0 ? '+' : ''}{formatINR(totalMtmPnl)}
                </strong>
              </div>
            </div>

            {positions.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No open F&amp;O positions yet. Click any Call/Put LTP in the Option Chain or Buy/Sell in Futures to place an order.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead>
                    <tr className="text-slate-400 text-[10px] uppercase border-b border-white/10">
                      <th className="py-2 text-left">Contract</th>
                      <th className="py-2 text-center">Side</th>
                      <th className="py-2 text-right">Lots (Qty)</th>
                      <th className="py-2 text-right">Avg Price</th>
                      <th className="py-2 text-right">Live LTP</th>
                      <th className="py-2 text-right">MTM P&amp;L</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map(pos => (
                      <tr key={pos.id} className="border-b border-white/5">
                        <td className="py-3 font-bold text-white">{pos.contractLabel}</td>
                        <td className="py-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            pos.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                          }`}>
                            {pos.side}
                          </span>
                        </td>
                        <td className="py-3 text-right text-slate-200">{pos.lots} ({pos.lots * pos.lotSize})</td>
                        <td className="py-3 text-right text-slate-300">₹{Number(pos?.avgPrice ?? 0).toFixed(2)}</td>
                        <td className="py-3 text-right text-white font-bold">₹{Number(pos?.currentLtp ?? pos?.avgPrice ?? 0).toFixed(2)}</td>
                        <td className={`py-3 text-right font-black ${(pos.pnl || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {(pos.pnl || 0) >= 0 ? '+' : ''}{formatINR(pos.pnl || 0)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            onClick={() => handleSquareOff(pos)}
                            disabled={submitting}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[10px] font-bold"
                          >
                            Square Off
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="glass-card p-5 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
            <h3 className="text-sm font-black text-white border-b border-white/10 pb-3">Recent F&amp;O Orders</h3>
            {fnoOrders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No F&amp;O orders executed yet.</div>
            ) : (
              <div className="space-y-2">
                {fnoOrders.slice(0, 15).map(ord => (
                  <div key={ord.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/60 border border-white/5 text-xs font-mono">
                    <div>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold mr-2 ${
                        ord.side === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}>
                        {ord.side}
                      </span>
                      <span className="font-bold text-white">{ord.contractLabel}</span>
                      <span className="text-[10px] text-slate-400 ml-2">{new Date(ord.time).toLocaleTimeString('en-IN')}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-white font-bold">{ord.lots} Lot ({ord.qty} Qty) @ ₹{Number(ord?.price ?? 0).toFixed(2)}</span>
                      {ord.realizedPnl !== undefined && (
                        <span className={`ml-3 font-bold ${ord.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          P&amp;L: {formatINR(ord.realizedPnl)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <StrategyBuilder
            spotPrice={chainData?.spotPrice || 24500}
            lotSize={chainData?.lotSize || 25}
            symbol={selectedSymbol}
          />
        </div>
      )}

      {/* F&O ORDER TICKET MODAL */}
      {ticket && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel w-full max-w-md rounded-3xl border border-cyan-500/30 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono uppercase text-cyan-400 font-bold">
                  {ticket.instrumentType === 'FUT' ? 'Futures Contract' : `${ticket.optionType} Option Contract`}
                </span>
                <h3 className="text-base font-black text-white mt-0.5">
                  {ticket.instrumentType === 'FUT'
                    ? `${ticket.underlying} FUT (${ticket.expiry})`
                    : `${ticket.underlying} ${ticket.strike.toLocaleString('en-IN')} ${ticket.optionType}`}
                </h3>
                <span className="text-[10px] text-slate-400 font-mono">
                  Expiry: {ticket.expiry} • 1 Lot = {ticket.lotSize} Qty • LTP: ₹{Number(ticket?.price ?? 0).toFixed(2)}
                </span>
              </div>
              <button onClick={() => setTicket(null)} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitOrder} className="space-y-4 text-xs">
              {/* BUY / SELL Switch */}
              <div className="flex gap-2 p-1 bg-slate-950 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setTicketSide('BUY')}
                  className={`flex-1 py-2 rounded-lg font-extrabold uppercase tracking-wider text-[11px] ${
                    ticketSide === 'BUY' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-slate-400'
                  }`}
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setTicketSide('SELL')}
                  className={`flex-1 py-2 rounded-lg font-extrabold uppercase tracking-wider text-[11px] ${
                    ticketSide === 'SELL' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' : 'text-slate-400'
                  }`}
                >
                  Sell / Write
                </button>
              </div>

              {/* Lots input */}
              <div className="space-y-2">
                <div className="flex justify-between text-[11px] font-mono">
                  <span className="text-slate-400 font-bold uppercase">Lots</span>
                  <span className="text-cyan-300 font-bold">Total Qty: {(ticketLots * ticket.lotSize).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={ticketLots}
                    onChange={(e) => setTicketLots(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-24 glass-input text-white font-mono text-center"
                  />
                  {[1, 2, 5, 10].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setTicketLots(n)}
                      className={`px-3 py-2 rounded-xl font-mono font-bold text-[11px] border ${
                        ticketLots === n ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40' : 'bg-slate-900 text-slate-400 border-white/10'
                      }`}
                    >
                      {n}L
                    </button>
                  ))}
                </div>
              </div>

              {/* Payoff Snapshot & SVG Curve */}
              {payoff && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-3 gap-2 text-center font-mono bg-slate-950/70 p-3 rounded-xl border border-white/5 text-[10px]">
                    <div>
                      <span className="text-slate-500 block">Breakeven</span>
                      <span className="text-white font-bold">{payoff.breakeven}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Max Profit</span>
                      <span className="text-emerald-400 font-bold">{payoff.maxProfit}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Max Loss</span>
                      <span className="text-rose-400 font-bold">{payoff.maxLoss}</span>
                    </div>
                  </div>
                  <PayoffChart
                    spot={chainData?.spotPrice || ticket.strike || ticket.price}
                    strike={ticket.strike || chainData?.spotPrice}
                    premium={ticket.price}
                    side={ticketSide}
                    instrumentType={ticket.instrumentType === 'FUT' ? 'FUT' : (ticket.optionType || 'CE')}
                    qty={ticketLots * (ticket.lotSize || 1)}
                  />
                </div>
              )}

              {/* Margin & Charges */}
              {estimate && (
                <div className="space-y-1.5 text-[10px] font-mono bg-slate-950/70 p-3.5 rounded-xl border border-white/5 text-slate-400">
                  <div className="flex justify-between">
                    <span>{ticket.instrumentType === 'FUT' || ticketSide === 'SELL' ? 'Margin Required' : 'Option Premium'}</span>
                    <span className="text-white font-bold">{formatINR(estimate.marginRequired)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Brokerage + STT + GST + Exchange</span>
                    <span>{formatINR(estimate.totalCharges)}</span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2 text-xs font-bold">
                    <span className="text-slate-200">Total Required</span>
                    <span className="text-cyan-300">{formatINR(estimate.estimatedTotal)}</span>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className={`w-full py-3 rounded-xl font-extrabold uppercase tracking-wider text-xs text-white transition-all ${
                  ticketSide === 'BUY' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {submitting ? 'Executing...' : `Confirm ${ticketSide} (${ticketLots} Lot)`}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
