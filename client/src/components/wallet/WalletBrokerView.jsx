import React, { useState, useEffect } from 'react';
import {
  Wallet, Landmark, ShieldCheck, Plus, Trash2,
  ArrowDownLeft, ArrowUpRight, CheckCircle2, X, CreditCard, Smartphone
} from 'lucide-react';
import {
  fetchBankOverview,
  linkBankAccount,
  removeBankAccount,
  createRazorpayDepositOrder,
  verifyRazorpayDeposit,
  withdrawToBank
} from '../../services/api.js';
import { formatINR } from '../../utils/formatters.js';

const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
};

export const WalletBrokerView = ({ onBalanceUpdated }) => {
  const [activeSubTab, setActiveSubTab] = useState('WALLET'); // WALLET, BANKS
  const [notice, setNotice] = useState(null);

  // Wallet & Bank State
  const [balance, setBalance] = useState(125000);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [depositAmt, setDepositAmt] = useState('5000');
  const [withdrawAmt, setWithdrawAmt] = useState('');
  const [selectedBankId, setSelectedBankId] = useState('');
  const [busyWallet, setBusyWallet] = useState(false);

  // Add Bank Form
  const [accountHolder, setAccountHolder] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [busyBank, setBusyBank] = useState(false);

  // Built-in Razorpay Sandbox Modal (used when server has no RAZORPAY_KEY_ID configured)
  const [sandboxModal, setSandboxModal] = useState(null); // { order, amount }
  const [sandboxMethod, setSandboxMethod] = useState('UPI');
  const [sandboxUpi, setSandboxUpi] = useState('investor@okaxis');

  const loadAll = async () => {
    try {
      const bankRes = await fetchBankOverview();
      if (bankRes) {
        setBalance(bankRes.availableBalance ?? 125000);
        const accs = bankRes.accounts || [];
        setBankAccounts(accs);
        if (accs.length > 0 && !selectedBankId) {
          const primary = accs.find(a => a.isPrimary) || accs[0];
          setSelectedBankId(primary.id);
        }
        setTransactions(bankRes.transactions || []);
      }
    } catch (err) {
      console.warn('Wallet load warning:', err.message);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDepositStart = async (e) => {
    e.preventDefault();
    const num = parseFloat(depositAmt);
    if (!num || num < 10) {
      setNotice({ type: 'error', text: 'Please enter at least ₹10 to deposit.' });
      return;
    }

    try {
      setBusyWallet(true);
      setNotice(null);
      const orderRes = await createRazorpayDepositOrder(num);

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
                  amount: num,
                  method: 'Razorpay Live Checkout'
                });
                setBalance(verifyRes.availableBalance);
                setNotice({ type: 'success', text: verifyRes.message });
                await loadAll();
                if (onBalanceUpdated) onBalanceUpdated({ updatedBalance: verifyRes.availableBalance });
              } catch (err) {
                setNotice({ type: 'error', text: err.message });
              }
            },
            theme: { color: '#06b6d4' }
          });
          rzp.open();
          setBusyWallet(false);
          return;
        }
      }

      // Open built-in Razorpay Sandbox Checkout modal
      setSandboxModal({ order: orderRes.order, amount: num });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Could not initiate Razorpay checkout.' });
    } finally {
      setBusyWallet(false);
    }
  };

  const handleSandboxPayConfirm = async () => {
    if (!sandboxModal) return;
    try {
      setBusyWallet(true);
      const verifyRes = await verifyRazorpayDeposit({
        razorpay_order_id: sandboxModal.order.id,
        razorpay_payment_id: `pay_sbx_${Date.now()}`,
        razorpay_signature: 'sandbox_verified_sig',
        amount: sandboxModal.amount,
        method: `Razorpay Sandbox (${sandboxMethod})`
      });
      setSandboxModal(null);
      setBalance(verifyRes.availableBalance);
      setNotice({ type: 'success', text: verifyRes.message });
      await loadAll();
      if (onBalanceUpdated) onBalanceUpdated({ updatedBalance: verifyRes.availableBalance });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyWallet(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    const num = parseFloat(withdrawAmt);
    if (!num || num <= 0) {
      setNotice({ type: 'error', text: 'Enter a valid withdrawal amount.' });
      return;
    }
    const bank = bankAccounts.find(b => b.id === selectedBankId) || bankAccounts[0];
    try {
      setBusyWallet(true);
      const res = await withdrawToBank({
        amount: num,
        bankAccountId: bank?.id,
        bankLabel: bank ? `${bank.bankName} (${bank.maskedAccount})` : 'Linked Bank Account'
      });
      setWithdrawAmt('');
      setBalance(res.availableBalance);
      setNotice({ type: 'success', text: res.message });
      await loadAll();
      if (onBalanceUpdated) onBalanceUpdated({ updatedBalance: res.availableBalance });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Withdrawal failed.' });
    } finally {
      setBusyWallet(false);
    }
  };

  const handleAddBank = async (e) => {
    e.preventDefault();
    try {
      setBusyBank(true);
      const res = await linkBankAccount({ accountHolder, bankName, accountNumber, ifsc });
      setBankAccounts(res.accounts || []);
      if (res.account) setSelectedBankId(res.account.id);
      setAccountHolder('');
      setBankName('');
      setAccountNumber('');
      setIfsc('');
      setNotice({ type: 'success', text: res.message });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Failed to link bank account.' });
    } finally {
      setBusyBank(false);
    }
  };

  const handleDeleteBank = async (id) => {
    const res = await removeBankAccount(id);
    setBankAccounts(res.accounts || []);
    setNotice({ type: 'success', text: 'Bank account unlinked.' });
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">

      {/* Top Status & Mode Banner */}
      <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full text-[10px] font-bold font-mono border flex items-center gap-1.5 bg-cyan-500/20 text-cyan-300 border-cyan-500/30">
              <ShieldCheck className="w-3.5 h-3.5" />
              PAPER TRADING SANDBOX MODE
            </span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-white mt-2">
            Wallet &amp; <span className="text-cyan-400">Bank Accounts</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Add funds via Razorpay UPI/Cards, withdraw to your linked bank account.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900/80 p-1 rounded-2xl border border-white/10 shrink-0">
          {[
            { id: 'WALLET', label: 'Wallet & Razorpay' },
            { id: 'BANKS', label: `Bank Accounts (${bankAccounts.length})` }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setActiveSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                activeSubTab === t.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className={`p-4 rounded-2xl border text-xs font-semibold flex items-center justify-between ${
          notice.type === 'success'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
            : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
        }`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="p-1 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: WALLET, RAZORPAY DEPOSIT & BANK WITHDRAWAL */}
      {activeSubTab === 'WALLET' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Deposit Card */}
          <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Wallet className="w-4 h-4 text-cyan-400" /> Available Wallet Cash
              </span>
              <span className="text-[10px] font-mono text-emerald-400 font-bold">Instant UPI Ready</span>
            </div>
            <div className="text-3xl font-black font-mono text-white">{formatINR(balance)}</div>

            <form onSubmit={handleDepositStart} className="space-y-3 pt-2 border-t border-white/10">
              <label className="text-[11px] font-bold text-slate-300 uppercase block">Add Money via Razorpay</label>
              <div className="grid grid-cols-4 gap-1.5">
                {[1000, 5000, 10000, 50000].map(amt => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setDepositAmt(String(amt))}
                    className="py-1.5 rounded-lg bg-slate-900 border border-white/10 hover:border-cyan-400/50 text-[10px] font-mono font-bold text-cyan-300"
                  >
                    +₹{(amt / 1000)}k
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="10"
                step="1"
                value={depositAmt}
                onChange={(e) => setDepositAmt(e.target.value)}
                placeholder="Enter amount (₹)"
                className="w-full glass-input text-white font-mono text-sm"
                required
              />
              <button
                type="submit"
                disabled={busyWallet}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
              >
                <ArrowDownLeft className="w-4 h-4" />
                {busyWallet ? 'Opening Checkout...' : 'Add Funds via Razorpay'}
              </button>
            </form>
          </div>

          {/* Withdraw to Bank Card */}
          <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-amber-400" /> Withdraw to Bank
              </span>
              <span className="text-[10px] font-mono text-slate-400">IMPS / NEFT</span>
            </div>

            <form onSubmit={handleWithdraw} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-400 uppercase block">Destination Bank Account</label>
                {bankAccounts.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('BANKS')}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-cyan-500/40 text-xs text-cyan-300 font-bold"
                  >
                    + Link a Bank Account First
                  </button>
                ) : (
                  <select
                    value={selectedBankId}
                    onChange={(e) => setSelectedBankId(e.target.value)}
                    className="w-full glass-input text-white text-xs"
                  >
                    {bankAccounts.map(b => (
                      <option key={b.id} value={b.id} className="bg-slate-950">
                        {b.bankName} ({b.maskedAccount}) • {b.ifsc}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-400 uppercase block">Withdrawal Amount (₹)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={withdrawAmt}
                  onChange={(e) => setWithdrawAmt(e.target.value)}
                  placeholder="e.g. 5000"
                  className="w-full glass-input text-white font-mono text-sm"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busyWallet || bankAccounts.length === 0}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 transition-all"
              >
                <ArrowUpRight className="w-4 h-4" />
                Withdraw to Bank Account
              </button>
            </form>
          </div>

          {/* Wallet Ledger */}
          <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-white/10 pb-2">
              Recent Wallet &amp; Bank Activity
            </h3>
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {transactions.length === 0 ? (
                <div className="text-xs text-slate-500 py-8 text-center">No wallet transactions yet.</div>
              ) : (
                transactions.slice(0, 12).map((txn, idx) => {
                  const isCredit = (txn.credit || 0) > 0;
                  return (
                    <div key={txn.id || idx} className="p-3 rounded-xl bg-slate-950/70 border border-white/5 flex items-center justify-between gap-2 text-xs font-mono">
                      <div className="min-w-0">
                        <p className="text-[11px] text-white font-semibold truncate font-sans">{txn.description}</p>
                        <span className="text-[9.5px] text-slate-500">{new Date(txn.payment_date || Date.now()).toLocaleString('en-IN')}</span>
                      </div>
                      <span className={`font-black shrink-0 ${isCredit ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isCredit ? '+' : '-'}{formatINR(isCredit ? txn.credit : txn.debit)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LINKED BANK ACCOUNTS */}
      {activeSubTab === 'BANKS' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
            <h3 className="text-sm font-black text-white">Your Linked Bank Accounts</h3>
            {bankAccounts.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">No bank accounts linked yet.</div>
            ) : (
              <div className="space-y-3">
                {bankAccounts.map(bank => (
                  <div key={bank.id} className="p-4 rounded-2xl bg-slate-950/70 border border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">{bank.bankName}</span>
                        {bank.isPrimary && (
                          <span className="px-2 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            PRIMARY
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono text-slate-300 mt-1">{bank.maskedAccount} • IFSC: {bank.ifsc}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">Holder: {bank.accountHolder}</p>
                    </div>
                    <button
                      onClick={() => handleDeleteBank(bank.id)}
                      className="p-2 rounded-xl border border-rose-500/30 text-rose-400 hover:bg-rose-500/10"
                      title="Unlink bank account"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-card p-6 rounded-3xl border border-white/10 bg-slate-950/30 space-y-4">
            <h3 className="text-sm font-black text-white">Link New Bank Account</h3>
            <form onSubmit={handleAddBank} className="space-y-3.5 text-xs">
              <div>
                <label className="text-slate-400 font-bold uppercase text-[10px] block mb-1">Account Holder Name</label>
                <input
                  type="text"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="e.g. Rahul Sharma"
                  className="w-full glass-input text-white"
                  required
                />
              </div>
              <div>
                <label className="text-slate-400 font-bold uppercase text-[10px] block mb-1">Bank Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. HDFC Bank, SBI, ICICI Bank"
                  className="w-full glass-input text-white"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-bold uppercase text-[10px] block mb-1">Account Number</label>
                  <input
                    type="text"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    placeholder="8–18 digit number"
                    className="w-full glass-input text-white font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-slate-400 font-bold uppercase text-[10px] block mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={ifsc}
                    onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                    placeholder="e.g. HDFC0000240"
                    className="w-full glass-input text-white font-mono uppercase"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busyBank}
                className="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold uppercase tracking-wider flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                {busyBank ? 'Verifying...' : 'Verify & Link Bank Account'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BUILT-IN RAZORPAY SANDBOX CHECKOUT MODAL */}
      {sandboxModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel w-full max-w-md rounded-3xl border border-cyan-500/40 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="text-[10px] font-mono text-cyan-400 font-bold uppercase">Razorpay Test Checkout (Sandbox)</span>
                <h3 className="text-base font-black text-white">FinNexa Trading Wallet</h3>
                <span className="text-[10px] font-mono text-slate-400">Order: {sandboxModal.order.id}</span>
              </div>
              <button onClick={() => setSandboxModal(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/80 border border-white/10 flex items-center justify-between font-mono">
              <span className="text-xs text-slate-400">Payable Amount</span>
              <span className="text-xl font-black text-emerald-400">{formatINR(sandboxModal.amount)}</span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {[
                { id: 'UPI', label: 'UPI / QR', icon: Smartphone },
                { id: 'CARD', label: 'Card', icon: CreditCard },
                { id: 'NETBANKING', label: 'NetBanking', icon: Landmark }
              ].map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSandboxMethod(m.id)}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 font-bold ${
                    sandboxMethod === m.id ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300' : 'bg-slate-900 border-white/10 text-slate-400'
                  }`}
                >
                  <m.icon className="w-4 h-4" />
                  <span className="text-[10px]">{m.label}</span>
                </button>
              ))}
            </div>

            {sandboxMethod === 'UPI' && (
              <div>
                <label className="text-[10px] text-slate-400 font-bold uppercase block mb-1">UPI ID</label>
                <input
                  type="text"
                  value={sandboxUpi}
                  onChange={(e) => setSandboxUpi(e.target.value)}
                  className="w-full glass-input text-white font-mono text-xs"
                />
              </div>
            )}

            <button
              onClick={handleSandboxPayConfirm}
              disabled={busyWallet}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busyWallet ? 'Verifying Payment...' : `Pay ${formatINR(sandboxModal.amount)} (Test Mode)`}
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
