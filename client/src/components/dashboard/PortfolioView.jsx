import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, TrendingDown, Wallet, Plus, ArrowUpRight, 
  DollarSign, PieChart, Layers, Repeat, Rocket, ShieldCheck, Download, FileSpreadsheet
} from 'lucide-react';
import {
  fetchUnifiedPortfolio,
  withdrawFunds,
  createRazorpayDepositOrder,
  verifyRazorpayDeposit,
  fetchBankOverview
} from '../../services/api.js';
import { resetPaperPortfolioApi } from '../../services/api/auth.js';
import { redeemMutualFund, redeemSipPlan } from '../../services/api/wealth.js';
import { fetchTaxReport, fetchPortfolioPerformance } from '../../services/phase2Api.js';
import { exportRowsToCsv } from '../../utils/exportCsv.js';
import { formatINR } from '../../utils/formatters.js';
import { useToast } from '../common/ToastProvider.jsx';
import { useConfirm } from '../common/ConfirmModal.jsx';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { PortfolioRebalancer } from './PortfolioRebalancer.jsx';
import { CsvImportModal } from './CsvImportModal.jsx';
import { SkeletonLoader } from '../common/SkeletonLoader.jsx';
import { StockAvatar } from '../common/StockAvatar.jsx';
import { Printer, RotateCcw, CreditCard, Smartphone, Landmark, X } from 'lucide-react';

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

export const PortfolioView = ({ onSelectStock, setActiveTab }) => {
  const { t } = useLanguage();
  const toast = useToast();
  const confirm = useConfirm();
  const { getLiveQuote } = useMarketData();
  const [portfolio, setPortfolio] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [portfolioTab, setPortfolioTab] = useState('ALL'); // ALL, STOCKS, MUTUAL_FUNDS, SIPS, IPOS, TAX
  const [taxReport, setTaxReport] = useState(null);
  const [taxLoading, setTaxLoading] = useState(false);
  const [perfData, setPerfData] = useState(null);
  const [perfLoading, setPerfLoading] = useState(false);
  const [redeemTarget, setRedeemTarget] = useState(null); // MF holding being redeemed
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);

  const loadPerfData = async () => {
    try {
      setPerfLoading(true);
      const data = await fetchPortfolioPerformance(30);
      setPerfData(data);
    } catch (err) {
      toast.warning(err.message || 'Unable to load equity curve.');
    } finally {
      setPerfLoading(false);
    }
  };

  const loadTaxReport = async () => {
    try {
      setTaxLoading(true);
      const data = await fetchTaxReport();
      setTaxReport(data);
    } catch (err) {
      toast.warning(err.message || 'Unable to load tax report.');
    } finally {
      setTaxLoading(false);
    }
  };
  
  // Funds Transaction State
  const [fundAmount, setFundAmount] = useState('');
  const [fundAction, setFundAction] = useState('DEPOSIT');
  const [fundLoading, setFundLoading] = useState(false);
  const [depositCheckout, setDepositCheckout] = useState(null); // { order, amount }
  const [payMethod, setPayMethod] = useState('UPI'); // UPI | NETBANKING | CARD
  const [upiId, setUpiId] = useState('');
  const [bankChoice, setBankChoice] = useState('HDFC Bank');
  const [linkedBanks, setLinkedBanks] = useState([]);
  const [selectedBankId, setSelectedBankId] = useState('');

  const loadPortfolioData = async () => {
    try {
      setLoading(true);
      const data = await fetchUnifiedPortfolio();
      setPortfolio(data);
      setError(null);
      if (localStorage.getItem('authToken')) {
        fetchBankOverview()
          .then((b) => {
            const accs = b?.accounts || [];
            setLinkedBanks(accs);
            if (accs[0] && !selectedBankId) setSelectedBankId(accs[0].id);
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to fetch portfolio details. Are you logged in?');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolioData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFundSubmit = async (e) => {
    e.preventDefault();
    const amountNum = parseFloat(fundAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.warning("Please enter a valid amount greater than 0");
      return;
    }

    if (fundAction === 'DEPOSIT') {
      if (amountNum < 10) {
        toast.warning("Minimum deposit amount is ₹10.");
        return;
      }
      try {
        setFundLoading(true);
        const orderRes = await createRazorpayDepositOrder(amountNum);

        // If real Razorpay keys are configured on Render, open Razorpay Checkout (UPI / Card / NetBanking / Bank)
        if (orderRes.mode !== 'SANDBOX_SIMULATION') {
          const loaded = await loadRazorpayScript();
          if (loaded && window.Razorpay) {
            const rzp = new window.Razorpay({
              key: orderRes.keyId,
              amount: orderRes.order.amount,
              currency: 'INR',
              name: 'FinNexa Trading Wallet',
              description: 'Wallet Deposit (UPI / NetBanking / Card)',
              order_id: orderRes.order.id,
              handler: async (response) => {
                try {
                  const verifyRes = await verifyRazorpayDeposit({
                    ...response,
                    amount: amountNum,
                    method: 'Razorpay Checkout'
                  });
                  toast.success(verifyRes.message || `Deposited ${formatINR(amountNum)} successfully.`);
                  setFundAmount('');
                  await loadPortfolioData();
                } catch (err) {
                  toast.error(err.message || 'Payment verification failed.');
                }
              },
              theme: { color: '#06b6d4' }
            });
            rzp.open();
            setFundLoading(false);
            return;
          }
        }

        // Open built-in Payment Options modal (UPI / NetBanking / Card)
        setDepositCheckout({ order: orderRes.order, amount: amountNum });
      } catch (err) {
        toast.error(err.message || 'Could not initiate payment checkout.');
      } finally {
        setFundLoading(false);
      }
      return;
    }

    // WITHDRAW to selected bank account
    try {
      setFundLoading(true);
      const bank = linkedBanks.find((b) => b.id === selectedBankId) || linkedBanks[0];
      const res = await withdrawFunds(amountNum, bank?.id || null);
      toast.success(res.message);
      setFundAmount('');
      await loadPortfolioData();
    } catch (err) {
      toast.error(err.message || 'Withdrawal failed');
    } finally {
      setFundLoading(false);
    }
  };

  const handleConfirmSandboxDeposit = async () => {
    if (!depositCheckout) return;
    if (payMethod === 'UPI' && upiId.trim() && !upiId.includes('@')) {
      toast.warning('Enter a valid UPI ID (e.g. name@okaxis) or leave blank.');
      return;
    }
    try {
      setFundLoading(true);
      const methodLabel =
        payMethod === 'UPI'
          ? `UPI${upiId.trim() ? ` (${upiId.trim()})` : ''}`
          : payMethod === 'NETBANKING'
          ? `NetBanking (${bankChoice})`
          : 'Debit / Credit Card';
      const verifyRes = await verifyRazorpayDeposit({
        razorpay_order_id: depositCheckout.order.id,
        razorpay_payment_id: `pay_sbx_${Date.now()}`,
        razorpay_signature: 'sandbox_verified_sig',
        amount: depositCheckout.amount,
        method: methodLabel
      });
      toast.success(verifyRes.message || `Added ${formatINR(depositCheckout.amount)} via ${methodLabel}.`);
      setDepositCheckout(null);
      setFundAmount('');
      await loadPortfolioData();
    } catch (err) {
      toast.error(err.message || 'Payment verification failed.');
    } finally {
      setFundLoading(false);
    }
  };

  const handleConfirmMfRedeem = async (e, redeemAll = false) => {
    if (e) e.preventDefault();
    if (!redeemTarget) return;
    try {
      setRedeemBusy(true);
      const res = await redeemMutualFund({
        fundId: redeemTarget.fundId,
        amount: redeemAll ? null : parseFloat(redeemAmount),
        redeemAll
      });
      toast.success(res.message || 'Mutual fund redeemed to wallet.');
      setRedeemTarget(null);
      setRedeemAmount('');
      await loadPortfolioData();
    } catch (err) {
      toast.error(err.message || 'Redemption failed.');
    } finally {
      setRedeemBusy(false);
    }
  };

  const handleRedeemSip = async (plan) => {
    const val = plan.currentValue || plan.totalInvested || 0;
    const ok = await confirm({
      title: `Redeem SIP ${plan.sipCode}?`,
      message: `This will withdraw ${formatINR(val)} from ${plan.fundName} directly into your wallet and mark the SIP as REDEEMED.`,
      confirmLabel: 'Redeem to Wallet',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await redeemSipPlan(plan.id);
      toast.success(res.message || 'SIP redeemed to wallet.');
      await loadPortfolioData();
    } catch (err) {
      toast.error(err.message || 'SIP redemption failed.');
    }
  };

  const handleResetPaperPortfolio = async () => {
    const ok = await confirm({
      title: 'Reset Paper Trading Portfolio?',
      message: 'This resets your simulated cash balance to ₹1,25,000 and restores default starter holdings.',
      confirmLabel: 'Reset Sandbox',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const token = localStorage.getItem('authToken');
      if (!token) {
        localStorage.removeItem('guestPortfolio');
        toast.success('Guest sandbox reset to ₹1,25,000.');
      } else {
        const res = await resetPaperPortfolioApi();
        toast.success(res?.message || 'Paper portfolio reset to ₹1,25,000.');
      }
      await loadPortfolioData();
    } catch (err) {
      toast.error(err.message || 'Unable to reset portfolio.');
    }
  };

  if (loading) {
    return <SkeletonLoader variant="dashboard" />;
  }

  if (error || !portfolio) {
    return (
      <div className="bg-[#111622] border border-slate-800 rounded-xl p-8 text-center max-w-md mx-auto my-10 space-y-3">
        <h3 className="text-base font-bold text-rose-400">Portfolio Session Unavailable</h3>
        <p className="text-xs text-slate-400 leading-relaxed">
          {error || "Could not retrieve unified portfolio."}
        </p>
      </div>
    );
  }

  const { 
    profile, 
    stockMetrics = { holdings: [] }, 
    mfMetrics = { holdings: [] }, 
    sipMetrics = { plans: [] }, 
    ipoMetrics = { applications: [] },
    allocation = []
  } = portfolio;

  const isOverallProfit = profile.overallProfit >= 0;
  const isTodayProfit = profile.todaysProfit >= 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      
      {/* 1. TOP CARDS OVERVIEW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Total Net Worth */}
        <div className="bg-[#111622] p-5 rounded-xl border border-slate-800">
          <span className="text-[11px] text-slate-400 font-medium block">
            {t('totalNetWorth')}
          </span>
          <div className="text-2xl font-bold font-mono text-white mt-1">
            {formatINR(profile.totalNetWorth)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-800 pt-2.5 mt-3 font-mono">
            <span>{t('availableCash')}:</span>
            <span className="text-emerald-400 font-semibold">{formatINR(profile.availableBalance)}</span>
          </div>
        </div>

        {/* Total Invested vs Current */}
        <div className="glass-card p-5 rounded-2xl border border-white/10">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block font-mono">
            Invested vs Current Value
          </span>
          <div className="text-2xl font-black font-mono text-white mt-1">
            {formatINR(profile.currentAssetsValue)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 border-t border-white/10 pt-2 mt-3 font-mono">
            <span>Invested:</span>
            <span className="text-slate-200 font-bold">{formatINR(profile.totalInvested)}</span>
          </div>
        </div>

        {/* Overall Profit / Loss */}
        <div className="glass-card p-5 rounded-2xl border border-white/10">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block font-mono">
            {t('overallPnl')}
          </span>
          <div className={`text-2xl font-black font-mono mt-1 ${isOverallProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
            {isOverallProfit ? '+' : ''}{formatINR(profile.overallProfit)}
          </div>
          <div className="flex items-center justify-between text-[11px] border-t border-white/10 pt-2 mt-3 font-mono">
            <span className="text-slate-400">Total Return:</span>
            <span className={`font-bold ${isOverallProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
              {isOverallProfit ? '+' : ''}{Number(profile?.overallProfitPercent ?? 0).toFixed(2)}%
            </span>
          </div>
        </div>

        {/* Day P&L & XIRR */}
        <div className="glass-card p-5 rounded-2xl border border-white/10">
          <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block font-mono">
            Today's P&L & XIRR
          </span>
          <div className={`text-2xl font-black font-mono mt-1 ${isTodayProfit ? 'text-emerald-400' : 'text-rose-400'}`}>
            {isTodayProfit ? '+' : ''}{formatINR(profile.todaysProfit)}
          </div>
          <div className="flex items-center justify-between text-[11px] border-t border-white/10 pt-2 mt-3 font-mono">
            <span className="text-slate-400">Annualized XIRR:</span>
            <span className="text-cyan-400 font-bold">{profile.xirr !== undefined && profile.xirr !== null ? `${profile.xirr}%` : '—'}</span>
          </div>
        </div>

      </div>

      {/* 2. ASSET BREAKDOWN PILLS & ALLOCATION BAR */}
      <div className="glass-card p-6 rounded-2xl border border-white/10 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
              Unified Asset Allocation Breakdown
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">Distributed multi-asset wealth distribution in Indian Rupees</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3 text-[11px] sm:text-xs font-mono">
            <span className="px-2.5 py-1 rounded-xl bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
              Stocks: <strong>{formatINR(stockMetrics.current)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
              Mutual Funds: <strong>{formatINR(mfMetrics.current)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-purple-500/10 text-purple-300 border border-purple-500/20">
              SIPs: <strong>{formatINR(sipMetrics.current)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-amber-500/10 text-amber-300 border border-amber-500/20">
              IPO ASBA: <strong>{formatINR(ipoMetrics.current)}</strong>
            </span>
          </div>
        </div>

        {/* Multi-segmented Allocation Bar */}
        <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden flex">
          {allocation.map((item, idx) => (
            <div
              key={idx}
              title={`${item.label}: ${Number(item.percent ?? 0).toFixed(1)}%`}
              style={{ width: `${item.percent}%`, backgroundColor: item.color }}
              className="h-full transition-all"
            ></div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-slate-400 pt-1">
          {allocation.map((item, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }}></span>
              <span>{item.label}: <strong className="text-slate-200">{Number(item.percent ?? 0).toFixed(1)}%</strong></span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. ASSETS SUB-NAVIGATION TABS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-white/10 scrollbar-none">
        {[
          { id: 'ALL', label: 'All Holdings', count: stockMetrics.holdings.length + mfMetrics.holdings.length },
          { id: 'STOCKS', label: `Stocks (${stockMetrics.holdings.length})` },
          { id: 'MUTUAL_FUNDS', label: `Mutual Funds (${mfMetrics.holdings.length})` },
          { id: 'SIPS', label: `Active SIPs (${sipMetrics.plans.length})` },
          { id: 'IPOS', label: `IPO Applications (${ipoMetrics.applications.length})` },
          { id: 'TAX', label: 'Tax Report (STCG/LTCG)' },
          { id: 'PERFORMANCE', label: 'Equity Curve & Risk' },
          { id: 'REBALANCER', label: 'Rebalancer' }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setPortfolioTab(tab.id);
              if (tab.id === 'TAX' && !taxReport) loadTaxReport();
              if (tab.id === 'PERFORMANCE' && !perfData) loadPerfData();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
              portfolioTab === tab.id
                ? 'bg-emerald-600/15 text-[#047857] border-[#047857]/40 border'
                : 'text-slate-400 hover:text-white bg-slate-900/40'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4. ASSET HOLDINGS TABLES */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Main Table Column */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* SECTION: STOCKS HOLDINGS */}
          {(portfolioTab === 'ALL' || portfolioTab === 'STOCKS') && (
            <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
              <div className="p-4 bg-white/5 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" /> Indian Stock Holdings ({stockMetrics.holdings.length})
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCsvImport(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30"
                  >
                    <FileSpreadsheet className="w-3 h-3" /> Import CSV
                  </button>
                  <span className="text-xs text-slate-400 font-mono">
                    Valuation: <strong className="text-white">{formatINR(stockMetrics.current)}</strong>
                  </span>
                </div>
              </div>

              {stockMetrics.holdings.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No equity stocks currently held.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Stock</th>
                        <th className="p-3.5 text-right">Qty</th>
                        <th className="p-3.5 text-right">Avg Buy</th>
                        <th className="p-3.5 text-right">CMP</th>
                        <th className="p-3.5 text-right">Current Value</th>
                        <th className="p-3.5 text-right">P&L</th>
                        <th className="p-3.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {stockMetrics.holdings.map((raw) => {
                        const live = getLiveQuote(raw.symbol);
                        const qty = Number(raw.qty ?? 0) || 0;
                        const avgPrice = Number(raw.avgPrice ?? raw.purchase_price ?? 0) || 0;
                        const livePrice = Number(live?.price ?? raw.currentPrice ?? avgPrice) || 0;
                        const currentValue = Number(live ? qty * livePrice : (raw.currentValue ?? qty * livePrice)) || 0;
                        const invested = qty * avgPrice;
                        const pnl = Number(live ? currentValue - invested : (raw.pnl ?? currentValue - invested)) || 0;
                        const pnlPercent = invested > 0 ? (pnl / invested) * 100 : Number(raw.pnlPercent ?? 0) || 0;
                        const s = { ...raw, qty, avgPrice, currentPrice: livePrice, currentValue, pnl, pnlPercent };
                        const isUp = s.pnl >= 0;
                        return (
                          <tr key={s.symbol} className="hover:bg-white/5 transition-colors">
                            <td className="p-3.5 font-bold font-sans text-white">
                              <div className="flex items-center gap-2.5">
                                <StockAvatar symbol={s.symbol} size="sm" />
                                <span
                                  onClick={() => onSelectStock && onSelectStock(s.symbol)}
                                  className="cursor-pointer hover:underline text-cyan-300"
                                >
                                  {s.symbol}
                                </span>
                              </div>
                            </td>
                            <td className="p-3.5 text-right text-slate-200">{s.qty}</td>
                            <td className="p-3.5 text-right text-slate-400">₹{Number(s.avgPrice ?? 0).toFixed(2)}</td>
                            <td className="p-3.5 text-right text-white font-bold">₹{Number(s.currentPrice ?? 0).toFixed(2)}</td>
                            <td className="p-3.5 text-right text-slate-200 font-bold">{formatINR(s.currentValue)}</td>
                            <td className={`p-3.5 text-right font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isUp ? '+' : ''}{formatINR(s.pnl)} ({Number(s.pnlPercent ?? 0).toFixed(2)}%)
                            </td>
                            <td className="p-3.5 text-center">
                              <button
                                onClick={() => onSelectStock && onSelectStock(s.symbol)}
                                className="px-2.5 py-1 rounded bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/20 text-[10px] font-bold"
                              >
                                Trade
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: INTERACTIVE PORTFOLIO REBALANCER */}
          {portfolioTab === 'REBALANCER' && (
            <PortfolioRebalancer
              stocksValue={stockMetrics.current ?? 0}
              mfValue={mfMetrics.current ?? 0}
              cashValue={profile.availableBalance ?? 0}
            />
          )}

          {/* SECTION: EQUITY CURVE, DRAWDOWN & BENCHMARK COMPARISON */}
          {portfolioTab === 'PERFORMANCE' && (
            <div className="glass-card rounded-2xl border border-cyan-500/20 overflow-hidden p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                  30-Day Equity Curve vs NIFTY 50 (Indexed = 100)
                </h3>
                <button
                  type="button"
                  onClick={loadPerfData}
                  className="px-3 py-1 rounded-lg text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-200"
                >
                  Refresh
                </button>
              </div>

              {perfLoading ? (
                <div className="py-10 text-center text-xs text-slate-400 font-mono">Computing drawdown &amp; Sharpe ratio...</div>
              ) : !perfData ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Sign in to view your equity curve, max drawdown, alpha, and Sharpe ratio.
                </div>
              ) : (() => {
                const { summary, curve } = perfData;
                const vals = curve.flatMap((c) => [c.portfolioIndex, c.benchmarkIndex]);
                const minV = Math.min(...vals) - 1;
                const maxV = Math.max(...vals) + 1;
                const w = 560;
                const h = 160;
                const pad = 20;
                const toX = (i) => pad + (i / Math.max(1, curve.length - 1)) * (w - pad * 2);
                const toY = (v) => pad + ((maxV - v) / (maxV - minV || 1)) * (h - pad * 2);
                const pPath = curve.map((c, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(c.portfolioIndex).toFixed(1)}`).join(' ');
                const bPath = curve.map((c, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(c.benchmarkIndex).toFixed(1)}`).join(' ');
                return (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-[10px] text-slate-400 block font-sans">Portfolio Return</span>
                        <span className={`text-sm font-bold ${summary.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {summary.totalReturnPct >= 0 ? '+' : ''}{summary.totalReturnPct}%
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-[10px] text-slate-400 block font-sans">Alpha vs NIFTY</span>
                        <span className={`text-sm font-bold ${summary.alphaPct >= 0 ? 'text-cyan-300' : 'text-rose-400'}`}>
                          {summary.alphaPct >= 0 ? '+' : ''}{summary.alphaPct}%
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-[10px] text-slate-400 block font-sans">Max Drawdown</span>
                        <span className="text-sm font-bold text-amber-300">-{summary.maxDrawdownPct}%</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                        <span className="text-[10px] text-slate-400 block font-sans">Sharpe Ratio (Est.)</span>
                        <span className="text-sm font-bold text-white">{summary.sharpeRatio}</span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#0d111a] border border-slate-800 p-3">
                      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-40">
                        <path d={bPath} fill="none" stroke="#64748b" strokeWidth="1.5" strokeDasharray="4 3" />
                        <path d={pPath} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
                      </svg>
                      <div className="flex items-center justify-end gap-4 text-[10px] font-mono mt-1">
                        <span className="text-cyan-300">— Portfolio</span>
                        <span className="text-slate-400">-- NIFTY 50 Benchmark</span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* SECTION: CAPITAL GAINS TAX REPORT (STCG/LTCG) */}
          {portfolioTab === 'TAX' && (
            <div className="glass-card rounded-2xl border border-emerald-500/20 overflow-hidden">
              <div className="p-4 bg-white/5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" /> Capital Gains Estimate (FY Rules)
                </span>
                {taxReport?.lots?.length > 0 && (
                  <div className="flex items-center gap-2 no-print">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    >
                      <Printer className="w-3 h-3" /> Print / PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportRowsToCsv(
                          'finnexa-tax-report.csv',
                          [
                            { label: 'Symbol', key: 'symbol' },
                            { label: 'Qty', key: 'qty' },
                            { label: 'Avg Buy', key: 'avgBuyPrice' },
                            { label: 'Current Price', key: 'currentPrice' },
                            { label: 'Unrealized Gain (INR)', key: 'unrealizedGain' },
                            { label: 'Holding Days', key: 'holdingDays' },
                            { label: 'Tax Term', key: 'taxTerm' }
                          ],
                          taxReport.lots
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30"
                    >
                      <Download className="w-3 h-3" /> Export CSV
                    </button>
                  </div>
                )}
              </div>

              {taxLoading ? (
                <div className="p-10 text-center text-xs text-slate-400 font-mono">Calculating STCG / LTCG lots...</div>
              ) : !taxReport ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  Sign in to generate your estimated STCG (20%) &amp; LTCG (12.5% above ₹1.25L) report.
                </div>
              ) : (
                <div className="p-4 space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                      <span className="text-[10px] text-slate-400 block font-sans">Unrealized STCG</span>
                      <span className="text-sm font-bold text-white">{formatINR(taxReport.summary.unrealizedStcg)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                      <span className="text-[10px] text-slate-400 block font-sans">Unrealized LTCG</span>
                      <span className="text-sm font-bold text-white">{formatINR(taxReport.summary.unrealizedLtcg)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                      <span className="text-[10px] text-slate-400 block font-sans">Est. STCG Tax (20%)</span>
                      <span className="text-sm font-bold text-amber-300">{formatINR(taxReport.summary.estimatedStcgTax)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-950/60 border border-white/5">
                      <span className="text-[10px] text-slate-400 block font-sans">Est. Total Tax</span>
                      <span className="text-sm font-bold text-rose-300">{formatINR(taxReport.summary.estimatedTotalTax)}</span>
                    </div>
                  </div>
                  {taxReport.taxLossHarvesting && (
                    <div className="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider font-mono">
                          Tax-Loss Harvesting Simulator
                        </span>
                        <span className="text-xs font-mono font-bold text-emerald-400">
                          Est. Savings: {formatINR(taxReport.taxLossHarvesting.estimatedTaxSavings)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] font-mono">
                        <div className="text-slate-300">
                          ST Loss Pool: <strong className="text-white">{formatINR(taxReport.taxLossHarvesting.harvestableStLoss)}</strong>
                        </div>
                        <div className="text-slate-300">
                          LT Loss Pool: <strong className="text-white">{formatINR(taxReport.taxLossHarvesting.harvestableLtLoss)}</strong>
                        </div>
                        <div className="text-slate-300">
                          Candidates: <strong className="text-white">{taxReport.taxLossHarvesting.candidateCount}</strong>
                        </div>
                      </div>
                      {taxReport.taxLossHarvesting.candidates?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {taxReport.taxLossHarvesting.candidates.slice(0, 5).map((c) => (
                            <span
                              key={`${c.symbol}_${c.taxTerm}`}
                              className="px-2 py-0.5 rounded-lg bg-slate-900/80 border border-slate-700/70 text-[10px] font-mono text-slate-200"
                            >
                              {c.symbol} ({c.taxTerm}): {formatINR(c.unrealizedLoss)} → saves {formatINR(c.estimatedTaxShield)}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="text-[10px] text-slate-400">{taxReport.taxLossHarvesting.note}</p>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400">{taxReport.disclaimer}</p>
                </div>
              )}
            </div>
          )}

          {/* SECTION: MUTUAL FUNDS HOLDINGS */}
          {(portfolioTab === 'ALL' || portfolioTab === 'MUTUAL_FUNDS') && (
            <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
              <div className="p-4 bg-white/5 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                  <PieChart className="w-3.5 h-3.5 text-emerald-400" /> Mutual Fund Holdings ({mfMetrics.holdings.length})
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  Valuation: <strong className="text-emerald-400">{formatINR(mfMetrics.current)}</strong>
                </span>
              </div>

              {mfMetrics.holdings.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No mutual fund holdings currently held.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Scheme Name</th>
                        <th className="p-3.5 text-right">Units</th>
                        <th className="p-3.5 text-right">Avg NAV</th>
                        <th className="p-3.5 text-right">Current NAV</th>
                        <th className="p-3.5 text-right">Invested</th>
                        <th className="p-3.5 text-right">Current Value</th>
                        <th className="p-3.5 text-right">P&L</th>
                        <th className="p-3.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {mfMetrics.holdings.map((m) => {
                        const isUp = m.pnl >= 0;
                        return (
                          <tr key={m.id || m.fundId} className="hover:bg-white/5 transition-colors">
                            <td className="p-3.5 font-bold font-sans text-white max-w-[220px] truncate">
                              {m.fundName}
                              <span className="text-[10px] block font-mono text-slate-400">{m.folioNumber}</span>
                            </td>
                            <td className="p-3.5 text-right text-slate-200">{m.units}</td>
                            <td className="p-3.5 text-right text-slate-400">₹{m.averageNav}</td>
                            <td className="p-3.5 text-right text-white font-bold">₹{m.currentNav}</td>
                            <td className="p-3.5 text-right text-slate-300">{formatINR(m.investedAmount)}</td>
                            <td className="p-3.5 text-right text-emerald-400 font-bold">{formatINR(m.currentValue)}</td>
                            <td className={`p-3.5 text-right font-bold ${isUp ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {isUp ? '+' : ''}{formatINR(m.pnl)} ({Number(m.pnlPercent ?? 0).toFixed(2)}%)
                            </td>
                            <td className="p-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  setRedeemTarget(m);
                                  setRedeemAmount(String(m.currentValue || ''));
                                }}
                                className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold"
                              >
                                Redeem
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: SIPS */}
          {(portfolioTab === 'ALL' || portfolioTab === 'SIPS') && (
            <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
              <div className="p-4 bg-white/5 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                  <Repeat className="w-3.5 h-3.5 text-purple-400" /> Active SIP Plans ({sipMetrics.plans.length})
                </span>
                <span className="text-xs text-purple-300 font-mono">
                  Valuation: <strong>{formatINR(sipMetrics.current)}</strong>
                </span>
              </div>

              {sipMetrics.plans.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No SIP plans active.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">SIP Code</th>
                        <th className="p-3.5">Fund Name</th>
                        <th className="p-3.5 text-right">Installment</th>
                        <th className="p-3.5 text-right">Paid</th>
                        <th className="p-3.5 text-right">Total Invested</th>
                        <th className="p-3.5 text-right">Next Due</th>
                        <th className="p-3.5 text-center">Status</th>
                        <th className="p-3.5 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {sipMetrics.plans.map((p) => (
                        <tr key={p.id} className="hover:bg-white/5 transition-colors">
                          <td className="p-3.5 text-cyan-400 font-bold">{p.sipCode}</td>
                          <td className="p-3.5 font-sans font-semibold text-white max-w-[200px] truncate">{p.fundName}</td>
                          <td className="p-3.5 text-right text-white font-bold">{formatINR(p.installmentAmount)}</td>
                          <td className="p-3.5 text-right text-slate-400">{p.installmentsPaid}</td>
                          <td className="p-3.5 text-right text-emerald-400 font-bold">{formatINR(p.totalInvested)}</td>
                          <td className="p-3.5 text-right text-purple-300">{p.nextInstallmentDate}</td>
                          <td className="p-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              p.status === 'ACTIVE' ? 'bg-emerald-500/20 text-emerald-300' :
                              p.status === 'PAUSED' ? 'bg-amber-500/20 text-amber-300' :
                              p.status === 'REDEEMED' ? 'bg-cyan-500/20 text-cyan-300' :
                              'bg-rose-500/20 text-rose-300'
                            }`}>
                              {p.status}
                            </span>
                          </td>
                          <td className="p-3.5 text-center">
                            {p.status !== 'REDEEMED' && p.status !== 'CANCELLED' && (p.currentValue || p.totalInvested) > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleRedeemSip(p)}
                                className="px-2.5 py-1 rounded bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-[10px] font-bold"
                              >
                                Redeem
                              </button>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-white/10 text-[10px] text-slate-400 font-bold">
                                Closed
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SECTION: IPOS */}
          {(portfolioTab === 'ALL' || portfolioTab === 'IPOS') && (
            <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
              <div className="p-4 bg-white/5 border-b border-white/10 flex items-center justify-between">
                <span className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-2">
                  <Rocket className="w-3.5 h-3.5 text-amber-400" /> IPO Applications ({ipoMetrics.applications.length})
                </span>
                <span className="text-xs text-amber-300 font-mono">
                  Blocked/Held: <strong>{formatINR(ipoMetrics.current)}</strong>
                </span>
              </div>

              {ipoMetrics.applications.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">No active IPO applications.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[10px]">
                      <tr>
                        <th className="p-3.5">Application No</th>
                        <th className="p-3.5">Company</th>
                        <th className="p-3.5 text-right">Lots</th>
                        <th className="p-3.5 text-right">Amount Held</th>
                        <th className="p-3.5 text-right">UPI Mandate</th>
                        <th className="p-3.5 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 font-mono">
                      {ipoMetrics.applications.map((app) => (
                        <tr key={app.id || app.applicationNo} className="hover:bg-white/5 transition-colors">
                          <td className="p-3.5 text-cyan-400 font-bold">{app.applicationNo || app.application_no}</td>
                          <td className="p-3.5 font-sans font-semibold text-white">{app.company}</td>
                          <td className="p-3.5 text-right text-slate-200">{app.lots} Lot(s)</td>
                          <td className="p-3.5 text-right text-emerald-400 font-bold">{formatINR(app.totalAmount || app.total_amount)}</td>
                          <td className="p-3.5 text-right text-slate-400">{app.upiId || app.upi_id}</td>
                          <td className="p-3.5 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300">
                              {app.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

        </div>

        {/* Right Column: Manage Funds / Deposit Simulation */}
        <div className="space-y-6">
          <div className="glass-card p-6 rounded-2xl border border-white/10 space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2 font-mono">
              <Wallet className="w-4 h-4 text-cyan-400" /> Virtual Trading Cash
            </h3>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-white/5 space-y-1">
              <span className="text-[10px] text-slate-400 uppercase font-mono block">Available Cash</span>
              <div className="text-2xl font-black font-mono text-emerald-400">
                {formatINR(profile.availableBalance)}
              </div>
            </div>

            <form onSubmit={handleFundSubmit} className="space-y-4 text-xs">
              <div className="flex gap-2 p-1 bg-slate-950/80 rounded-xl border border-white/5">
                <button
                  type="button"
                  onClick={() => setFundAction('DEPOSIT')}
                  className={`flex-1 py-2 rounded-lg font-bold transition-all text-center ${
                    fundAction === 'DEPOSIT' ? 'bg-emerald-600 text-white text-white-keep shadow-sm' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Deposit
                </button>
                <button
                  type="button"
                  onClick={() => setFundAction('WITHDRAW')}
                  className={`flex-1 py-2 rounded-lg font-bold transition-all text-center ${
                    fundAction === 'WITHDRAW' ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' : 'text-slate-400'
                  }`}
                >
                  Withdraw
                </button>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-semibold">Amount (₹)</label>
                <input
                  type="number"
                  min={fundAction === 'DEPOSIT' ? '10' : '1'}
                  step="1"
                  required
                  placeholder="Enter amount in ₹"
                  value={fundAmount}
                  onChange={(e) => setFundAmount(e.target.value)}
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              {fundAction === 'WITHDRAW' && linkedBanks.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-slate-300 font-semibold">Withdraw to Bank Account</label>
                  <select
                    value={selectedBankId}
                    onChange={(e) => setSelectedBankId(e.target.value)}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                  >
                    {linkedBanks.map((b) => (
                      <option key={b.id} value={b.id} className="bg-slate-900">
                        {b.bankName} ({b.maskedAccount}){b.isPrimary ? ' — Primary' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="submit"
                disabled={fundLoading}
                className={`w-full py-3 rounded-xl font-extrabold uppercase tracking-wider text-xs shadow-md transition-all ${
                  fundAction === 'DEPOSIT'
                    ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 shadow-rose-600/20 text-white'
                }`}
              >
                {fundLoading
                  ? 'Opening checkout...'
                  : fundAction === 'DEPOSIT'
                  ? 'Choose Payment & Deposit'
                  : 'Withdraw to Bank'}
              </button>
            </form>

            {setActiveTab && (
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className="w-full py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-[11px] font-semibold text-cyan-300 transition-colors"
              >
                Manage Bank Accounts &amp; Razorpay →
              </button>
            )}

            <button
              type="button"
              onClick={handleResetPaperPortfolio}
              className="w-full py-2 rounded-lg border border-slate-700 hover:border-amber-500/40 bg-slate-900/60 hover:bg-amber-500/10 text-[11px] font-semibold text-slate-300 hover:text-amber-300 flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Paper Portfolio (₹1.25L)
            </button>
          </div>
        </div>

      </div>

      {/* Deposit Payment Method / Checkout Modal */}
      {depositCheckout && (
        <div
          className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !fundLoading && setDepositCheckout(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#111622] border border-slate-700 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Select Payment Method</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Deposit <strong className="text-emerald-400 font-mono">{formatINR(depositCheckout.amount)}</strong> to FinNexa Wallet
                </p>
              </div>
              <button
                type="button"
                onClick={() => !fundLoading && setDepositCheckout(null)}
                className="p-1 text-slate-400 hover:text-white rounded"
                aria-label="Close payment modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px] font-semibold">
              {[
                { id: 'UPI', label: 'UPI', Icon: Smartphone },
                { id: 'NETBANKING', label: 'Bank / NB', Icon: Landmark },
                { id: 'CARD', label: 'Card', Icon: CreditCard }
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPayMethod(id)}
                  className={`py-2.5 px-2 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                    payMethod === id
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {payMethod === 'UPI' && (
              <div className="space-y-1.5 text-xs">
                <label className="text-slate-300 font-medium block">UPI ID (GPay / PhonePe / Paytm)</label>
                <input
                  type="text"
                  placeholder="yourname@okaxis"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
            )}

            {payMethod === 'NETBANKING' && (
              <div className="space-y-1.5 text-xs">
                <label className="text-slate-300 font-medium block">Select Bank Account</label>
                <select
                  value={bankChoice}
                  onChange={(e) => setBankChoice(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                >
                  {linkedBanks.map((b) => (
                    <option key={b.id} value={`${b.bankName} (${b.maskedAccount})`} className="bg-slate-900">
                      {b.bankName} ({b.maskedAccount})
                    </option>
                  ))}
                  {['HDFC Bank', 'ICICI Bank', 'SBI NetBanking', 'Axis Bank', 'Kotak Mahindra Bank'].map((bk) => (
                    <option key={bk} value={bk} className="bg-slate-900">{bk}</option>
                  ))}
                </select>
              </div>
            )}

            {payMethod === 'CARD' && (
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-[11px] text-slate-300 leading-relaxed">
                Sandbox Card Checkout — no real card number required. Set <code className="text-cyan-300">RAZORPAY_KEY_ID</code> &amp; <code className="text-cyan-300">RAZORPAY_KEY_SECRET</code> on Render to launch live Razorpay Card/UPI checkout.
              </div>
            )}

            <div className="flex gap-2 pt-1 text-xs">
              <button
                type="button"
                disabled={fundLoading}
                onClick={() => setDepositCheckout(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={fundLoading}
                onClick={handleConfirmSandboxDeposit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                {fundLoading ? 'Verifying...' : `Pay ${formatINR(depositCheckout.amount)}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mutual Fund Redemption Modal */}
      {redeemTarget && (
        <div
          className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !redeemBusy && setRedeemTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#111622] border border-slate-700 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Redeem Mutual Fund Units</h3>
                <p className="text-xs text-slate-400 mt-0.5">{redeemTarget.fundName}</p>
              </div>
              <button
                type="button"
                disabled={redeemBusy}
                onClick={() => setRedeemTarget(null)}
                aria-label="Close redeem modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs font-mono bg-slate-950/70 p-3 rounded-xl border border-slate-800">
              <div>
                <span className="text-[10px] text-slate-400 block font-sans">Available Units</span>
                <span className="text-white font-bold">{redeemTarget.units}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-400 block font-sans">Current Value</span>
                <span className="text-emerald-400 font-bold">{formatINR(redeemTarget.currentValue)}</span>
              </div>
            </div>

            <form onSubmit={(e) => handleConfirmMfRedeem(e, false)} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-300 font-semibold block">Redemption Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  max={redeemTarget.currentValue}
                  step="0.01"
                  required
                  value={redeemAmount}
                  onChange={(e) => setRedeemAmount(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2 font-mono text-white focus:outline-none focus:border-emerald-400"
                />
                <div className="grid grid-cols-3 gap-2 pt-1">
                  {[
                    { label: '25%', pct: 0.25 },
                    { label: '50%', pct: 0.5 },
                    { label: '100% (All)', pct: 1 }
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setRedeemAmount((Number(redeemTarget.currentValue || 0) * opt.pct).toFixed(2))}
                      className="py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-mono font-bold text-slate-200"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  disabled={redeemBusy}
                  onClick={() => setRedeemTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={redeemBusy}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  {redeemBusy ? 'Redeeming...' : 'Redeem Amount'}
                </button>
              </div>
              <button
                type="button"
                disabled={redeemBusy}
                onClick={() => handleConfirmMfRedeem(null, true)}
                className="w-full py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 font-bold"
              >
                Redeem Full Holding ({formatINR(redeemTarget.currentValue)})
              </button>
            </form>
          </div>
        </div>
      )}

      <CsvImportModal
        open={showCsvImport}
        onClose={() => setShowCsvImport(false)}
        onImported={loadPortfolioData}
        toast={toast}
      />

    </div>
  );
};
