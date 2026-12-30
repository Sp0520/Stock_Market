import React, { useState, useEffect } from 'react';
import {
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Rocket,
  PieChart,
  Repeat,
  ChevronRight,
  Wallet,
  Newspaper,
  ExternalLink,
  Activity,
} from 'lucide-react';
import {
  fetchStocksList,
  fetchMarketIndices,
  fetchUnifiedPortfolio,
  fetchIpos,
  fetchMutualFunds,
  fetchSipPlans,
  fetchLiveNews,
} from '../../services/api.js';
import { formatINR, formatPercent } from '../../utils/formatters.js';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { Sparkline } from '../common/Sparkline.jsx';
import { StockAvatar } from '../common/StockAvatar.jsx';

export const HomeDashboardView = ({ onSelectStock, setActiveTab, currentUser }) => {
  const { t } = useLanguage();
  const { indices: liveIndices, stocksMap: liveStocksMap, connected: streamConnected } = useMarketData();
  const [loading, setLoading] = useState(true);
  const [indices, setIndices] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [portfolio, setPortfolio] = useState(null);
  const [ipos, setIpos] = useState([]);
  const [mutualFunds, setMutualFunds] = useState([]);
  const [sips, setSips] = useState([]);
  const [news, setNews] = useState([]);

  useEffect(() => {
    const loadHomeData = async () => {
      try {
        setLoading(true);
        const [indData, stkData, ipoData, mfData, newsData] = await Promise.all([
          fetchMarketIndices().catch(() => []),
          fetchStocksList().catch(() => []),
          fetchIpos('ALL').catch(() => []),
          fetchMutualFunds('ALL').catch(() => []),
          fetchLiveNews().catch(() => []),
        ]);

        setIndices(indData || []);
        setStocks(stkData || []);
        setIpos(ipoData || []);
        setMutualFunds(mfData || []);
        setNews(newsData || []);

        const token = localStorage.getItem('authToken');
        if (token) {
          const [portData, sipData] = await Promise.all([
            fetchUnifiedPortfolio().catch(() => null),
            fetchSipPlans().catch(() => []),
          ]);
          setPortfolio(portData);
          setSips(sipData || []);
        }
      } catch (err) {
        console.error('Home dashboard loading error:', err);
      } finally {
        setLoading(false);
      }
    };

    loadHomeData();
  }, []);

  // Merge live SSE ticks into displayed indices & stocks without extra polling
  const effectiveIndices =
    Array.isArray(liveIndices) && liveIndices.length > 0 ? liveIndices : indices;
  const effectiveStocks = stocks.map((s) => {
    const key = String(s.symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '');
    const live = liveStocksMap[key];
    return live ? { ...s, price: live.price, change: live.change, changePercent: live.changePercent } : s;
  });

  const sortedStocks = [...effectiveStocks].sort((a, b) => b.changePercent - a.changePercent);
  const topGainers = sortedStocks.slice(0, 5);
  const topLosers = [...effectiveStocks].sort((a, b) => a.changePercent - b.changePercent).slice(0, 5);

  const openIpos = ipos.filter((i) => i.status === 'OPEN' || i.status === 'CURRENT');
  const upcomingIpos = ipos.filter((i) => i.status === 'UPCOMING');

  if (loading) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex justify-between items-center gap-4">
            <div className="space-y-2 w-64">
              <div className="skeleton h-3 w-36" />
              <div className="skeleton h-7 w-56" />
            </div>
            <div className="flex gap-2">
              <div className="skeleton h-9 w-28" />
              <div className="skeleton h-9 w-32" />
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="skeleton h-20 w-full" />
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((k) => (
            <div key={k} className="skeleton h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  const userGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

  const displayName = currentUser ? `${currentUser.firstname || currentUser.name || 'Investor'}` : 'Guest Investor';
  const availableMargin = portfolio?.profile?.availableBalance ?? currentUser?.availableBalance ?? 125000.0;
  const totalInvested = portfolio?.profile?.totalInvested ?? 0;
  const currentAssetsValue = portfolio?.profile?.currentAssetsValue ?? 0;
  const overallProfit = portfolio?.profile?.overallProfit ?? 0;
  const overallProfitPercent = portfolio?.profile?.overallProfitPercent ?? 0;
  const totalNetWorth = portfolio?.profile?.totalNetWorth ?? availableMargin;
  const isProfit = overallProfit >= 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* 1. ACCOUNT & HOLDINGS SUMMARY HEADER */}
      <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-400 font-semibold font-sans">
                <span className={`w-1.5 h-1.5 rounded-full ${streamConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                Paper Sandbox &middot; Simulated / Delayed Prices
              </span>
              {sips.length > 0 && (
                <span>{sips.length} Active SIP{sips.length > 1 ? 's' : ''}</span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {userGreeting()}, {displayName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="px-3.5 py-2 rounded-xl border border-slate-700 bg-[#0b0e14] hover:bg-slate-800/70 text-xs font-semibold text-slate-200 transition-colors flex items-center gap-1.5"
            >
              <Wallet className="w-3.5 h-3.5 text-[#047857]" />
              Add Virtual Cash
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stocks')}
              className="px-4 py-2 rounded-xl bg-[#047857] hover:bg-[#065f46] text-xs font-semibold text-white text-white-keep transition-colors flex items-center gap-1.5"
            >
              <Activity className="w-3.5 h-3.5" />
              Open Stocks
            </button>
          </div>
        </div>

        {/* 4-Column Margin & Valuation Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-3 sm:p-3.5 rounded-xl bg-[#0b0e14] border border-slate-800/90 min-w-0">
            <span className="text-[11px] text-slate-400 block truncate">{t('availableCash')}</span>
            <span className="text-base sm:text-xl font-bold font-mono text-white mt-1 block truncate">
              {formatINR(availableMargin)}
            </span>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-[#0b0e14] border border-slate-800/90 min-w-0">
            <span className="text-[11px] text-slate-400 block truncate">Invested Capital</span>
            <span className="text-base sm:text-xl font-bold font-mono text-white mt-1 block truncate">
              {formatINR(totalInvested)}
            </span>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-[#0b0e14] border border-slate-800/90 min-w-0">
            <span className="text-[11px] text-slate-400 block truncate">Holdings Value</span>
            <span className="text-base sm:text-xl font-bold font-mono text-white mt-1 block truncate">
              {formatINR(currentAssetsValue)}
            </span>
          </div>

          <div className="p-3 sm:p-3.5 rounded-xl bg-[#0b0e14] border border-slate-800/90 min-w-0">
            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
              <span className="truncate">Net Worth / P&amp;L</span>
              <span className={`font-mono font-semibold shrink-0 ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                {isProfit ? '+' : ''}
                {Number(overallProfitPercent || 0).toFixed(2)}%
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 mt-1">
              <span className="text-base sm:text-xl font-bold font-mono text-white">
                {formatINR(totalNetWorth)}
              </span>
              <span className={`text-[11px] sm:text-xs font-mono font-semibold ${isProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
                {isProfit ? '+' : ''}
                {formatINR(overallProfit)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. BENCHMARK INDICES */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {effectiveIndices.map((idx, i) => {
          const isPos = Number(idx.change ?? 0) >= 0;
          return (
            <div
              key={idx.symbol}
              onClick={() => (onSelectStock ? onSelectStock(idx.symbol) : setActiveTab('markets'))}
              className="lift-card bg-[#111622] border border-slate-800 rounded-2xl p-4 cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-slate-100 group-hover:text-[#047857] transition-colors truncate">
                    {idx.name || idx.symbol}
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-[#0b0e14] border border-slate-800 shrink-0">
                    {String(idx.symbol || '').toUpperCase() === 'USD/INR' || String(idx.symbol || '').toUpperCase() === 'USDINR' ? 'FX' : idx.exchange}
                  </span>
                </div>
                <span
                  className={`flex items-center text-[11px] font-semibold font-mono px-1.5 py-0.5 rounded-md shrink-0 ${
                    isPos ? 'bg-emerald-500/12 text-emerald-400' : 'bg-rose-500/12 text-rose-400'
                  }`}
                >
                  {isPos ? <ArrowUpRight className="w-3 h-3 mr-0.5" /> : <ArrowDownRight className="w-3 h-3 mr-0.5" />}
                  {formatPercent(idx.changePercent)}
                </span>
              </div>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <span className="text-base font-bold font-mono text-white block">
                    {Number(idx.price || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span className={`text-[10px] font-mono ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isPos ? '+' : ''}
                    {Number(idx.change ?? 0).toFixed(2)}
                  </span>
                </div>
                <Sparkline positive={isPos} seed={i + 1} width={86} height={26} />
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. QUICK PRODUCT LAUNCHER */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { id: 'stocks', title: 'Equities', desc: '7,900+ NSE & BSE', icon: Layers },
          { id: 'fno', title: 'F&O Chain', desc: 'Options & Futures', icon: TrendingUp },
          { id: 'wallet', title: 'Funds & Broker', desc: 'UPI, Bank & Demat', icon: Wallet },
          { id: 'ipo', title: 'IPO Desk', desc: 'ASBA Applications', icon: Rocket },
          { id: 'mutual-funds', title: 'Mutual Funds', desc: 'Direct AMFI NAVs', icon: PieChart },
          { id: 'sip', title: 'SIP Orders', desc: 'Recurring Plans', icon: Repeat },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className="text-left bg-[#111622] hover:bg-[#161d2d] border border-slate-800 hover:border-slate-700 rounded-xl p-3.5 transition-colors group"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="w-7 h-7 rounded-lg bg-[#0b0e14] border border-slate-800 flex items-center justify-center text-[#047857]">
                <item.icon className="w-3.5 h-3.5" />
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-300 transition-colors" />
            </div>
            <div className="text-xs font-semibold text-white">{item.title}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
          </button>
        ))}
      </div>

      {/* 4. MARKET MOVERS TABLES (TOP GAINERS & LOSERS) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top Gainers */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">{t('topGainers')}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('markets')}
              className="text-xs font-semibold text-[#047857] hover:underline transition-colors"
            >
              View All &rarr;
            </button>
          </div>

          <div className="divide-y divide-slate-800/70">
            {topGainers.map((s) => (
              <div
                key={s.symbol}
                onClick={() => onSelectStock(s.symbol)}
                className="px-5 py-3 flex items-center justify-between hover:bg-[#161d2d] cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <StockAvatar symbol={s.symbol} name={s.name} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{s.symbol}</div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[190px]">{s.name}</div>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-xs font-semibold text-slate-100">{formatINR(s.price)}</div>
                  <div className="text-[11px] text-emerald-400 font-medium">
                    +{Number(s.changePercent ?? 0).toFixed(2)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Losers */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-rose-400" />
              <h3 className="text-sm font-semibold text-white">{t('topLosers')}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('markets')}
              className="text-xs font-semibold text-[#047857] hover:underline transition-colors"
            >
              Market Depth &rarr;
            </button>
          </div>

          <div className="divide-y divide-slate-800/70">
            {topLosers.map((s) => (
              <div
                key={s.symbol}
                onClick={() => onSelectStock(s.symbol)}
                className="px-5 py-3 flex items-center justify-between hover:bg-[#161d2d] cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 pr-3">
                  <StockAvatar symbol={s.symbol} name={s.name} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">{s.symbol}</div>
                    <div className="text-[11px] text-slate-400 truncate max-w-[190px]">{s.name}</div>
                  </div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-xs font-semibold text-slate-100">{formatINR(s.price)}</div>
                  <div className="text-[11px] text-rose-400 font-medium">
                    {Number(s.changePercent ?? 0).toFixed(2)}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 5. IPOS & MUTUAL FUNDS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Rocket className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">{t('ipoWatch')}</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('ipo')}
              className="text-xs font-semibold text-[#047857] hover:underline transition-colors"
            >
              All IPOs ({ipos.length}) &rarr;
            </button>
          </div>

          <div className="divide-y divide-slate-800/70">
            {([...openIpos, ...upcomingIpos].length > 0 ? [...openIpos, ...upcomingIpos] : ipos).slice(0, 3).map((ipo) => (
              <div
                key={ipo.id}
                onClick={() => setActiveTab('ipo')}
                className="px-5 py-3.5 hover:bg-[#161d2d] cursor-pointer flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0b0e14] border border-slate-800 flex items-center justify-center text-xs font-mono font-bold text-slate-300 shrink-0">
                    {(ipo.symbol || ipo.company || 'IP').slice(0, 3)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white text-xs truncate">{ipo.company}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                          ipo.status === 'OPEN'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                        }`}
                      >
                        {ipo.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Price: {ipo.issuePrice} &bull; Lot: {ipo.lotSize} shares
                    </p>
                  </div>
                </div>

                <div className="text-right font-mono shrink-0">
                  <div className="text-xs font-semibold text-white">{formatINR(ipo.minInvestment)}</div>
                  <div className="text-[10px] text-amber-400 font-medium">{ipo.gmp}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-white">Direct Mutual Funds</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('mutual-funds')}
              className="text-xs font-semibold text-[#047857] hover:underline transition-colors"
            >
              Explore ({mutualFunds.length}) &rarr;
            </button>
          </div>

          <div className="divide-y divide-slate-800/70">
            {mutualFunds.slice(0, 3).map((mf) => (
              <div
                key={mf.id}
                onClick={() => setActiveTab('mutual-funds')}
                className="px-5 py-3.5 hover:bg-[#161d2d] cursor-pointer flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white text-xs truncate">{mf.name}</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-[#0b0e14] border border-slate-800 text-slate-400 shrink-0">
                      {mf.category}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {mf.fundHouse} &bull; Exp: {mf.expenseRatio}
                  </p>
                </div>

                <div className="text-right font-mono shrink-0">
                  <div className="text-xs font-semibold text-white">₹{mf.nav}</div>
                  <div className="text-[10px] text-emerald-400 font-medium">3Y +{mf.return3Y}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. MARKET NEWS */}
      <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Newspaper className="w-4 h-4 text-[#047857]" />
            <h3 className="text-sm font-semibold text-white">Market Headlines</h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('news')}
            className="text-xs font-semibold text-[#047857] hover:underline transition-colors"
          >
            All News &rarr;
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-800/80">
          {news.slice(0, 3).map((item, idx) => (
            <div key={item.id || idx} className="p-4 flex flex-col justify-between gap-3 hover:bg-[#161d2d] transition-colors">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span className="text-[#047857] font-semibold">{item.source || 'Financial Express'}</span>
                  <span>{item.time || 'Today'}</span>
                </div>
                <h4 className="text-xs font-semibold text-slate-100 leading-snug line-clamp-2">
                  {item.title}
                </h4>
              </div>
              <div className="flex items-center justify-between text-[10px]">
                <span className="px-2 py-0.5 rounded bg-[#0b0e14] border border-slate-800 text-slate-400 font-mono">
                  {item.category || 'Indian Market'}
                </span>
                {item.link && (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-400 hover:underline flex items-center gap-1"
                  >
                    Read <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
