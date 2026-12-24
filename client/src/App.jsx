import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { FinanceHubNavbar } from './components/layout/FinanceHubNavbar.jsx';
import { LiveTickerStrip } from './components/layout/LiveTickerStrip.jsx';
import MobileBottomNav from './components/layout/MobileBottomNav.jsx';
import { BrokerQuickDock } from './components/layout/BrokerQuickDock.jsx';
import { BackgroundLayer } from './components/common/BackgroundLayer.jsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.jsx';
import { ToastProvider, useToast } from './components/common/ToastProvider.jsx';
import { ConfirmProvider } from './components/common/ConfirmModal.jsx';
import { CommandPalette } from './components/common/CommandPalette.jsx';
import { MarketDataProvider, useMarketData } from './context/MarketDataContext.jsx';
import { ThemeProvider, useTheme } from './context/ThemeContext.jsx';
import { LanguageProvider, useLanguage } from './context/LanguageContext.jsx';
import { Sun, Moon, PanelRightOpen } from 'lucide-react';
import { LoginView } from './components/auth/LoginView.jsx';
import { AuthModal } from './components/auth/AuthModal.jsx';
import { fetchUnifiedPortfolio, fetchCurrentAuthUser, resetAdminPersonalSandbox } from './services/api.js';
import { logoutUserApi } from './services/api/auth.js';
import { formatINR } from './utils/formatters.js';

// Route-level code splitting: load each heavy view chunk only when visited
const HomeDashboardView = lazy(() => import('./components/dashboard/HomeDashboardView.jsx').then(m => ({ default: m.HomeDashboardView })));
const TradingTerminalView = lazy(() => import('./components/dashboard/TradingTerminalView.jsx').then(m => ({ default: m.TradingTerminalView })));
const TradeFlowView = lazy(() => import('./components/dashboard/TradeFlowView.jsx').then(m => ({ default: m.TradeFlowView })));
const MarketView = lazy(() => import('./components/dashboard/MarketView.jsx').then(m => ({ default: m.MarketView })));
const FnoView = lazy(() => import('./components/fno/FnoView.jsx').then(m => ({ default: m.FnoView })));
const WalletBrokerView = lazy(() => import('./components/wallet/WalletBrokerView.jsx').then(m => ({ default: m.WalletBrokerView })));
const IpoView = lazy(() => import('./components/ipo/IpoView.jsx').then(m => ({ default: m.IpoView })));
const MutualFundsView = lazy(() => import('./components/mutualfunds/MutualFundsView.jsx').then(m => ({ default: m.MutualFundsView })));
const SipView = lazy(() => import('./components/sip/SipView.jsx').then(m => ({ default: m.SipView })));
const PortfolioView = lazy(() => import('./components/dashboard/PortfolioView.jsx').then(m => ({ default: m.PortfolioView })));
const OrdersView = lazy(() => import('./components/orders/OrdersView.jsx').then(m => ({ default: m.OrdersView })));
const CalculatorsView = lazy(() => import('./components/calculators/CalculatorsView.jsx').then(m => ({ default: m.CalculatorsView })));
const WatchlistView = lazy(() => import('./components/dashboard/WatchlistView.jsx').then(m => ({ default: m.WatchlistView })));
const NewsView = lazy(() => import('./components/dashboard/NewsView.jsx').then(m => ({ default: m.NewsView })));
const AiInsightsView = lazy(() => import('./components/dashboard/AiInsightsView.jsx').then(m => ({ default: m.AiInsightsView })));
const AdminView = lazy(() => import('./components/admin/AdminView.jsx').then(m => ({ default: m.AdminView })));

const VALID_TABS = new Set([
  'dashboard', 'markets', 'stocks', 'fno', 'wallet', 'ipo',
  'mutual-funds', 'sip', 'portfolio', 'orders', 'calculators',
  'watchlist', 'news', 'ai', 'admin', 'profile'
]);

function parseHashRoute() {
  if (typeof window === 'undefined') return { tab: 'dashboard', ticker: 'RELIANCE' };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { tab: 'dashboard', ticker: 'RELIANCE' };
  const [tabPart, tickerPart] = raw.split('/');
  const tab = VALID_TABS.has(tabPart) ? tabPart : 'dashboard';
  const ticker = tickerPart ? decodeURIComponent(tickerPart).toUpperCase() : 'RELIANCE';
  return { tab, ticker };
}

function ViewLoader() {
  return (
    <div className="max-w-7xl mx-auto py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
      <div className="w-7 h-7 rounded-full border-2 border-blue-500/30 border-t-blue-400 animate-spin" />
      <span className="text-xs font-mono tracking-wide">Loading module...</span>
    </div>
  );
}

function AppShell() {
  const toast = useToast();
  const { theme, toggleTheme, brokerTheme, setBrokerTheme } = useTheme();
  const { lang, setLang, t } = useLanguage();
  const [showQuickDock, setShowQuickDock] = useState(false);
  const initialRoute = parseHashRoute();
  const [activeTab, setActiveTabState] = useState(initialRoute.tab);
  const [viewMode, setViewMode] = useState('FINNEXA_TERMINAL');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedStockTicker, setSelectedStockTicker] = useState(initialRoute.ticker);
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [ownerPreviewMode, setOwnerPreviewMode] = useState(false);

  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const authExpiredNotifiedRef = useRef(false);

  const marketStream = useMarketData();

  // Auto-sign-out cleanly if the stored JWT becomes invalid/expired (e.g. after redeploy)
  useEffect(() => {
    const onAuthExpired = () => {
      if (authExpiredNotifiedRef.current) return;
      authExpiredNotifiedRef.current = true;
      setCurrentUser(null);
      setIsGuestMode(false);
      setOwnerPreviewMode(false);
      toast.warning('Your session expired. Please sign in again.');
    };
    window.addEventListener('finnexa:auth-expired', onAuthExpired);
    return () => window.removeEventListener('finnexa:auth-expired', onAuthExpired);
  }, [toast]);

  // Global Ctrl+K / Cmd+K shortcut for instant stock & page navigation
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Sync URL hash for deep linking, refresh persistence & browser back/forward
  const navigateTo = useCallback((tab, ticker = null) => {
    const safeTab = VALID_TABS.has(tab) ? tab : 'dashboard';
    setActiveTabState(safeTab);
    const nextTicker = ticker ? String(ticker).toUpperCase() : selectedStockTicker;
    if (ticker) setSelectedStockTicker(nextTicker);
    const nextHash = safeTab === 'stocks' && nextTicker ? `#/stocks/${encodeURIComponent(nextTicker)}` : `#/${safeTab}`;
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, [selectedStockTicker]);

  useEffect(() => {
    const onHashChange = () => {
      const { tab, ticker } = parseHashRoute();
      setActiveTabState(tab);
      if (tab === 'stocks' && ticker) setSelectedStockTicker(ticker);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const [portfolio, setPortfolio] = useState({
    profile: {
      name: 'Rahul Sharma',
      email: 'rahul.sharma@investor.in',
      availableBalance: 125000.00,
      totalInvested: 132000.00,
      currentAssetsValue: 154205.13,
      totalNetWorth: 279205.13,
      todaysProfit: 1250.40,
      todaysProfitPercent: 0.81,
      overallProfit: 22205.13,
      overallProfitPercent: 16.82,
      xirr: 18.42
    },
    stockMetrics: { invested: 87000, current: 95800, pnl: 8800, holdings: [] },
    mfMetrics: { invested: 45000, current: 52405, pnl: 7405, holdings: [] },
    sipMetrics: { invested: 42000, current: 44543, plans: [] },
    ipoMetrics: { invested: 14820, current: 17042, applications: [] },
    allocation: []
  });

  // Load user from storage on mount and verify role from backend when available
  useEffect(() => {
    const token = localStorage.getItem('authToken');
    const storedUser = localStorage.getItem('currentUser');
    if (token && storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setCurrentUser(parsed);
        fetchCurrentAuthUser()
          .then((verifiedUser) => {
            if (verifiedUser) {
              setCurrentUser((prev) => {
                if (!prev) return null;
                const synced = { ...prev, role: verifiedUser.role };
                try { localStorage.setItem('currentUser', JSON.stringify(synced)); } catch {}
                return synced;
              });
            }
          })
          .catch(() => {});
      } catch {}
    }
  }, []);

  const isAdmin = String(currentUser?.role || '').toLowerCase() === 'admin';

  useEffect(() => {
    if (!isAdmin && activeTab === 'admin') {
      navigateTo('dashboard');
    }
  }, [isAdmin, activeTab, navigateTo]);

  const loadPortfolio = async () => {
    const token = localStorage.getItem('authToken');
    if (!token) {
      try {
        const storedGuest = localStorage.getItem('guestPortfolio');
        if (storedGuest) {
          const guestData = JSON.parse(storedGuest);
          if (guestData?.profile) {
            setPortfolio((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                availableBalance: guestData.profile.availableBalance ?? prev.profile.availableBalance
              },
              stockMetrics: {
                ...prev.stockMetrics,
                holdings: guestData.holdings || prev.stockMetrics?.holdings || []
              }
            }));
          }
        }
      } catch {}
      return;
    }
    try {
      const data = await fetchUnifiedPortfolio();
      if (data) {
        setPortfolio(data);
        if (data.profile) {
          setCurrentUser((prev) => {
            if (!prev) return null;
            const updated = { ...prev, availableBalance: data.profile.availableBalance };
            try { localStorage.setItem('currentUser', JSON.stringify(updated)); } catch {}
            return updated;
          });
        }
      }
    } catch (err) {
      console.warn('Portfolio sync fallback:', err.message);
    }
  };

  useEffect(() => {
    if (currentUser || isGuestMode) {
      loadPortfolio();
    }
  }, [currentUser, isGuestMode]);

  const handleSelectStock = (symbol) => {
    navigateTo('stocks', symbol);
  };

  const handleOrderExecuted = (res) => {
    if (res && typeof res.updatedBalance === 'number') {
      if (currentUser) {
        setCurrentUser((prev) => (prev ? { ...prev, availableBalance: res.updatedBalance } : null));
      } else {
        setPortfolio((prev) => ({
          ...prev,
          profile: { ...prev.profile, availableBalance: res.updatedBalance }
        }));
      }
    }
    loadPortfolio();
  };

  const handleLoginSuccess = (userObj) => {
    authExpiredNotifiedRef.current = false;
    setCurrentUser(userObj);
    setOwnerPreviewMode(false);
    navigateTo('dashboard');
    toast.success(`Welcome back, ${userObj?.firstname || userObj?.name || 'Investor'}!`);
    loadPortfolio();
  };

  const handleLogOut = async () => {
    try {
      await logoutUserApi();
    } catch {
      // proceed with client logout even if server is offline
    }
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    setCurrentUser(null);
    setIsGuestMode(false);
    setOwnerPreviewMode(false);
    navigateTo('dashboard');
    toast.info('Logged out successfully.');
  };

  if (!currentUser && !isGuestMode) {
    return (
      <LoginView
        onLoginSuccess={(userObj) => {
          authExpiredNotifiedRef.current = false;
          setCurrentUser(userObj);
          setIsGuestMode(false);
          setOwnerPreviewMode(false);
          navigateTo('dashboard');
          toast.success(`Signed in as ${userObj?.firstname || userObj?.name || 'Investor'}.`);
        }}
        onContinueAsGuest={() => {
          setIsGuestMode(true);
          setOwnerPreviewMode(false);
          toast.info('Guest sandbox mode active — simulated trades only.');
        }}
      />
    );
  }

  const handleResetAdminSandbox = async () => {
    try {
      const res = await resetAdminPersonalSandbox(500000);
      await loadPortfolio();
      toast.success(res?.message || 'Admin personal sandbox reset to ₹5,00,000.');
    } catch (err) {
      toast.error('Failed resetting admin sandbox: ' + err.message);
    }
  };

  // DEDICATED OWNER / ADMIN DASHBOARD
  if (isAdmin && !ownerPreviewMode) {
    return (
      <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex flex-col font-sans relative">
        <BackgroundLayer activeTab="admin" />

        <header className="sticky top-0 z-50 bg-[#0f141f]/95 backdrop-blur-md border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center text-white font-bold text-xs">
                A
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="brand-font text-base sm:text-lg font-bold text-white tracking-tight">
                    Fin<span className="text-blue-400">Nexa</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    OWNER CONSOLE
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-400">
                  Admin ID: {currentUser?.email || 'admin@finnexa.in'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOwnerPreviewMode(true);
                  navigateTo('dashboard');
                  loadPortfolio();
                }}
                className="px-3.5 py-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-xs font-semibold text-blue-300 transition-colors"
              >
                My Personal Dashboard
              </button>
              <button
                type="button"
                onClick={handleLogOut}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-3 py-5 sm:p-6 overflow-y-auto">
          <ErrorBoundary onReset={() => navigateTo('dashboard')}>
            <Suspense fallback={<ViewLoader />}>
              <AdminView
                currentUser={currentUser}
                onOpenPersonalDashboard={() => {
                  setOwnerPreviewMode(true);
                  navigateTo('dashboard');
                  loadPortfolio();
                }}
                onResetPersonalSandbox={handleResetAdminSandbox}
              />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    );
  }

  const currentAvailableBalance = currentUser ? currentUser.availableBalance : portfolio.profile.availableBalance;

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100 flex flex-col font-sans relative">
      <BackgroundLayer activeTab={activeTab} />

      {isAdmin && ownerPreviewMode && (
        <div className="bg-[#111622] border-b border-blue-500/30 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-3 z-50">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 font-mono font-semibold text-[10px]">
              ADMIN PERSONAL DASHBOARD
            </span>
            <span className="font-mono text-slate-400 text-[11px]">
              Isolated Admin Sandbox — Test stocks, F&amp;O, wallet, IPOs &amp; portfolio without affecting user metrics
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetAdminSandbox}
              className="px-3 py-1 rounded-md bg-[#0b0e14] hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium text-[11px] transition-colors"
            >
              Reset Test Wallet (₹5L)
            </button>
            <button
              type="button"
              onClick={() => setOwnerPreviewMode(false)}
              className="px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] transition-colors"
            >
              Return to Owner Console
            </button>
          </div>
        </div>
      )}

      <FinanceHubNavbar
        activeTab={activeTab}
        setActiveTab={navigateTo}
        onSelectStock={handleSelectStock}
        availableBalance={currentAvailableBalance}
        currentUser={currentUser}
        onLogout={handleLogOut}
      />

      <LiveTickerStrip onSelectStock={handleSelectStock} />

      {/* Compact live stream, IST market status & Ctrl+K quick jump bar */}
      <div className="max-w-7xl w-full mx-auto px-4 pt-2 flex items-center justify-between gap-3 text-[10px] font-mono text-slate-400">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111622] hover:bg-slate-800 border border-slate-800 hover:border-blue-500/40 text-slate-300 transition-colors"
          >
            <span>{t('quickJump')}</span>
            <kbd className="px-1 py-0.2 rounded bg-slate-900 border border-slate-700 text-[9px] text-slate-400">Ctrl+K</kbd>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#111622] hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-3 h-3 text-amber-300" /> : <Moon className="w-3 h-3 text-blue-400" />}
            <span className="hidden sm:inline">{theme === 'dark' ? t('light') : t('dark')}</span>
          </button>
          <div className="inline-flex items-center rounded-md bg-[#111622] border border-slate-800 overflow-hidden" role="group" aria-label="Language switcher">
            {[
              { code: 'en', label: 'EN' },
              { code: 'hi', label: 'हिं' },
              { code: 'gu', label: 'ગુ' }
            ].map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => setLang(item.code)}
                className={`px-1.5 py-1 text-[9px] font-bold transition-colors ${
                  lang === item.code ? 'bg-blue-600/30 text-blue-300' : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="hidden md:inline-flex items-center rounded-md bg-[#111622] border border-slate-800 overflow-hidden" role="group" aria-label="Broker UI style">
            {[
              { id: 'finnexa', label: 'FinNexa', dot: 'bg-cyan-400' },
              { id: 'groww', label: 'Groww', dot: 'bg-[#00d09c]' },
              { id: 'upstox', label: 'Upstox', dot: 'bg-violet-500' },
              { id: 'angelone', label: 'Angel One', dot: 'bg-orange-500' }
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setBrokerTheme(preset.id)}
                title={`Switch UI/UX to ${preset.label} style`}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold transition-colors ${
                  brokerTheme === preset.id ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${preset.dot}`} />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowQuickDock((v) => !v)}
            title="Toggle Broker Watchlist Dock"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors ${
              showQuickDock
                ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                : 'bg-[#111622] hover:bg-slate-800 border-slate-800 text-slate-300'
            }`}
          >
            <PanelRightOpen className="w-3 h-3" />
            <span className="hidden sm:inline">Dock</span>
          </button>
        </div>

        {marketStream.marketStatus && (
          <div className="flex items-center gap-2">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                marketStream.connected ? (marketStream.marketStatus.isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400') : 'bg-slate-500'
              }`}
            />
            <span className="hidden sm:inline">{marketStream.marketStatus.label}</span>
            <span className="hidden sm:inline text-slate-600">•</span>
            <span className={marketStream.connected ? 'text-cyan-400' : 'text-slate-500'}>
              {marketStream.connected ? t('liveSse') : t('fallback')}
            </span>
          </div>
        )}
      </div>

      <main key={activeTab} className="view-enter flex-1 px-3 py-4 sm:p-4 md:p-6 pb-24 lg:pb-8 overflow-y-auto space-y-6">
        <ErrorBoundary onReset={() => navigateTo('dashboard')}>
          <Suspense fallback={<ViewLoader />}>
            {activeTab === 'dashboard' && (
              <HomeDashboardView
                onSelectStock={handleSelectStock}
                setActiveTab={navigateTo}
                currentUser={currentUser}
              />
            )}

            {activeTab === 'markets' && (
              <MarketView onSelectStock={handleSelectStock} />
            )}

            {activeTab === 'stocks' && (
              <div className="space-y-5 max-w-7xl mx-auto">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
                  <div className="flex items-center gap-1 bg-[#111622] p-1 rounded-lg border border-slate-800 w-full sm:w-auto">
                    <button
                      onClick={() => setViewMode('FINNEXA_TERMINAL')}
                      className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors text-center ${
                        viewMode === 'FINNEXA_TERMINAL' ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Chart Terminal
                    </button>
                    <button
                      onClick={() => setViewMode('TRADE_FLOW')}
                      className={`flex-1 sm:flex-none px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors text-center ${
                        viewMode === 'TRADE_FLOW' ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Quick Order Pad
                    </button>
                  </div>

                  {!currentUser ? (
                    <button
                      onClick={() => setShowAuthModal(true)}
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold w-full sm:w-auto text-center transition-colors"
                    >
                      Sign In to Trade
                    </button>
                  ) : (
                    <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
                      <span className="text-xs text-emerald-400 font-medium font-mono">KYC: Verified</span>
                      <button
                        onClick={handleLogOut}
                        className="py-1.5 px-3 text-xs font-medium rounded-lg border border-slate-800 text-rose-300 bg-[#111622] hover:border-rose-500/40 transition-colors"
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>

                {viewMode === 'FINNEXA_TERMINAL' ? (
                  <TradingTerminalView
                    selectedSymbol={selectedStockTicker}
                    onOrderExecuted={handleOrderExecuted}
                  />
                ) : (
                  <TradeFlowView
                    selectedSymbol={selectedStockTicker}
                    onOrderExecuted={handleOrderExecuted}
                  />
                )}
              </div>
            )}

            {activeTab === 'fno' && (
              <FnoView onOrderExecuted={handleOrderExecuted} />
            )}

            {activeTab === 'wallet' && (
              <WalletBrokerView onBalanceUpdated={handleOrderExecuted} />
            )}

            {activeTab === 'ipo' && <IpoView />}

            {activeTab === 'mutual-funds' && (
              <MutualFundsView onStartSipWithFund={() => navigateTo('sip')} />
            )}

            {activeTab === 'sip' && <SipView />}

            {activeTab === 'portfolio' && (
              <PortfolioView
                onSelectStock={handleSelectStock}
                setActiveTab={navigateTo}
              />
            )}

            {activeTab === 'orders' && <OrdersView />}

            {activeTab === 'calculators' && <CalculatorsView />}

            {activeTab === 'watchlist' && (
              <WatchlistView onSelectStock={handleSelectStock} />
            )}

            {activeTab === 'news' && <NewsView />}

            {activeTab === 'ai' && <AiInsightsView />}

            {activeTab === 'admin' && isAdmin && (
              <AdminView currentUser={currentUser} />
            )}

            {activeTab === 'profile' && (
              <div className="max-w-2xl mx-auto glass-card p-8 space-y-6 rounded-3xl border border-white/10">
                <div className="flex items-center gap-4 border-b border-white/10 pb-4">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-cyan-400 to-emerald-400 flex items-center justify-center text-black font-black text-lg shadow-lg">
                    {currentUser ? (currentUser.firstname?.[0] || 'U') : 'IN'}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-white">
                      {currentUser ? `${currentUser.firstname || currentUser.name} ${currentUser.lastname || ''}` : 'Guest Account'}
                    </h2>
                    <p className="text-xs text-emerald-400 font-mono">SEBI KYC Status: VERIFIED</p>
                  </div>
                </div>

                {currentUser ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                    <div className="bg-slate-950/60 p-4 rounded-xl border border-white/5 space-y-1">
                      <span className="text-[10px] text-slate-400 block font-sans">Email Address</span>
                      <span className="text-white font-extrabold">{currentUser.email}</span>
                    </div>
                    <div className="bg-slate-950/60 p-4 rounded-xl border border-white/5 space-y-1">
                      <span className="text-[10px] text-slate-400 block font-sans">Mobile Number</span>
                      <span className="text-white font-extrabold">{currentUser.mobile_number || currentUser.mobile || '9876543210'}</span>
                    </div>
                    <div className="bg-slate-950/60 p-4 rounded-xl border border-white/5 space-y-1">
                      <span className="text-[10px] text-slate-400 block font-sans">PAN Card Number</span>
                      <span className="text-cyan-400 font-extrabold uppercase">{currentUser.PANCARD_number || currentUser.pan || 'ABCDE1234F'}</span>
                    </div>
                    <div className="bg-slate-950/60 p-4 rounded-xl border border-white/5 space-y-1">
                      <span className="text-[10px] text-slate-400 block font-sans">Available Wallet Balance</span>
                      <span className="text-emerald-400 font-extrabold">{formatINR(currentUser.availableBalance)}</span>
                    </div>
                    <div className="bg-slate-950/60 p-4 rounded-xl border border-white/5 space-y-1 col-span-1 md:col-span-2">
                      <span className="text-[10px] text-slate-400 block font-sans">Permanent Residential Address</span>
                      <span className="text-slate-200 font-sans block pt-0.5 leading-relaxed">{currentUser.address || 'Mumbai, Maharashtra, India'}</span>
                    </div>

                    <div className="col-span-1 md:col-span-2 pt-4 flex gap-3">
                      {isAdmin && (
                        <button
                          onClick={() => setOwnerPreviewMode(false)}
                          className="flex-1 py-3 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl"
                        >
                          Open Owner Console
                        </button>
                      )}
                      <button
                        onClick={handleLogOut}
                        className="flex-1 py-3 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-md shadow-rose-600/10 rounded-xl uppercase tracking-wider transition-all"
                      >
                        Log Out Session
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-10 space-y-4">
                    <p className="text-xs text-slate-400">You are currently trading under a Guest session.</p>
                    <button
                      onClick={() => setShowAuthModal(true)}
                      className="py-2.5 px-6 bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold rounded-xl shadow-lg transition-all"
                    >
                      Log In to Access Profile
                    </button>
                  </div>
                )}
              </div>
            )}
          </Suspense>
        </ErrorBoundary>
      </main>

      <MobileBottomNav activeTab={activeTab} setActiveTab={navigateTo} />

      <BrokerQuickDock
        open={showQuickDock}
        onClose={() => setShowQuickDock(false)}
        onSelectStock={handleSelectStock}
        brokerTheme={brokerTheme}
      />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      <CommandPalette
        isOpen={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onNavigate={(tab) => navigateTo(tab)}
        onSelectStock={handleSelectStock}
        isAdmin={isAdmin}
      />
    </div>
  );
}

export function App() {
  return (
    <LanguageProvider>
      <ThemeProvider>
        <ToastProvider>
          <ConfirmProvider>
            <MarketDataProvider>
              <AppShell />
            </MarketDataProvider>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </LanguageProvider>
  );
}

export default App;
