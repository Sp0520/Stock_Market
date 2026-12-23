import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, Users, Rocket, Layers, History, 
  Megaphone, Plus, Trash2, AlertTriangle, X, RefreshCw, Search, ClipboardList,
  Activity, CheckCircle2, RotateCcw, ExternalLink
} from 'lucide-react';
import { 
  fetchAdminStats, fetchAdminUsers, updateUserBalance, 
  fetchAdminOrders, fetchAnnouncements, createAnnouncement, deleteAnnouncement,
  fetchIpos, createAdminIpo, updateAdminIpo, deleteAdminIpo,
  fetchAdminIpoApplications, updateAdminIpoApplicationStatus,
  fetchAdminHealthCheck
} from '../../services/api.js';
import { formatINR } from '../../utils/formatters.js';
import { fetchAdminAuditLogs } from '../../services/phase2Api.js';
import { getApiBaseUrl } from '../../services/api/core.js';
import { exportRowsToCsv } from '../../utils/exportCsv.js';
import { useToast } from '../common/ToastProvider.jsx';
import { useConfirm } from '../common/ConfirmModal.jsx';

export const AdminView = ({ currentUser, onOpenPersonalDashboard, onResetPersonalSandbox }) => {
  const toast = useToast();
  const confirm = useConfirm();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [ipos, setIpos] = useState([]);
  const [ipoApplications, setIpoApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [activeTab, setActiveTab] = useState('STATS'); // STATS, USERS, IPOS, IPO_APPS, ORDERS, ANNOUNCEMENTS, HEALTH
  const [healthReport, setHealthReport] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSource, setAuditSource] = useState('MEMORY');
  const [auditFilter, setAuditFilter] = useState('ALL');
  const [auditLoading, setAuditLoading] = useState(false);
  const [serverHealth, setServerHealth] = useState(null);

  useEffect(() => {
    fetch(`${getApiBaseUrl()}/health`)
      .then((r) => r.json())
      .then((d) => { if (d?.success) setServerHealth(d); })
      .catch(() => {});
  }, []);

  const loadAuditLogs = async (action = auditFilter) => {
    try {
      setAuditLoading(true);
      const data = await fetchAdminAuditLogs({ limit: 150, action });
      setAuditLogs(data.logs || []);
      setAuditSource(data.source || 'MEMORY');
    } catch (err) {
      toast.error('Failed loading audit logs: ' + err.message);
    } finally {
      setAuditLoading(false);
    }
  };
  const [userSearch, setUserSearch] = useState('');
  const [ipoSearch, setIpoSearch] = useState('');
  const [ipoStatusFilter, setIpoStatusFilter] = useState('ALL');

  // Adjust User Balance Modal
  const [balanceModalUser, setBalanceModalUser] = useState(null);
  const [newBalance, setNewBalance] = useState('');

  // Add/Edit IPO Modal
  const [showIpoModal, setShowIpoModal] = useState(false);
  const [editingIpo, setEditingIpo] = useState(null);
  const [ipoForm, setIpoForm] = useState({
    company: '',
    ipoName: '',
    symbol: '',
    logo: '🚀',
    issuePrice: '',
    minPrice: 100,
    maxPrice: 120,
    lotSize: 50,
    minInvestment: 6000,
    gmp: '+₹15.00',
    status: 'UPCOMING',
    openDate: '',
    closeDate: '',
    listingDate: '',
    listingPrice: '',
    issueSize: '₹1,500 Cr',
    freshIssue: '₹1,000 Cr',
    ofs: '₹500 Cr',
    description: ''
  });

  // Announcement Form Modal
  const [showAnnModal, setShowAnnModal] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annCat, setAnnCat] = useState('MARKET_ALERT');
  const [annSev, setAnnSev] = useState('INFO');

  const loadAdminData = async () => {
    try {
      setLoading(true);
      setAuthError(null);
      const [sData, uData, oData, aData, iData, appData] = await Promise.all([
        fetchAdminStats(),
        fetchAdminUsers(),
        fetchAdminOrders(),
        fetchAnnouncements(),
        fetchIpos('ALL').catch(() => []),
        fetchAdminIpoApplications().catch(() => [])
      ]);
      setStats(sData);
      setUsers(uData || []);
      setOrders(oData || []);
      setAnnouncements(aData || []);
      setIpos(iData || []);
      setIpoApplications(appData || []);
      fetchAdminHealthCheck()
        .then((hData) => setHealthReport(hData))
        .catch(() => {});
    } catch (err) {
      console.error("Admin data loading failed:", err);
      setAuthError(err.message || 'Admin access denied');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (String(currentUser?.role || '').toLowerCase() === 'admin') {
      loadAdminData();
    } else {
      setAuthError('Restricted: Only the authorized administrator can view this panel.');
      setLoading(false);
    }
  }, [currentUser]);

  const handleRunHealthCheck = async () => {
    try {
      setHealthLoading(true);
      const data = await fetchAdminHealthCheck();
      setHealthReport(data);
    } catch (err) {
      toast.error("System health check failed: " + err.message);
    } finally {
      setHealthLoading(false);
    }
  };

  const handleUpdateBalance = async (e) => {
    e.preventDefault();
    try {
      await updateUserBalance(balanceModalUser.id, parseFloat(newBalance));
      toast.success(`Wallet updated for ${balanceModalUser.name}`);
      setBalanceModalUser(null);
      await loadAdminData();
    } catch (err) {
      toast.error("Failed updating balance: " + err.message);
    }
  };

  const handleIpoSubmit = async (e) => {
    e.preventDefault();
    try {
      const minP = parseFloat(ipoForm.minPrice) || 0;
      const maxP = parseFloat(ipoForm.maxPrice) || minP;
      const lotS = parseInt(ipoForm.lotSize, 10) || 1;
      const payload = {
        ...ipoForm,
        ipoName: ipoForm.ipoName || `${ipoForm.company} IPO`,
        symbol: String(ipoForm.symbol || '').toUpperCase().trim(),
        minPrice: minP,
        maxPrice: maxP,
        lotSize: lotS,
        minInvestment: Math.round(maxP * lotS),
        issuePrice: ipoForm.issuePrice || `₹${minP} - ₹${maxP}`,
        listingPrice: ipoForm.listingPrice ? parseFloat(ipoForm.listingPrice) : undefined
      };
      if (editingIpo) {
        await updateAdminIpo(editingIpo.id, payload);
        toast.success("IPO record updated successfully");
      } else {
        await createAdminIpo(payload);
        toast.success("New IPO created successfully");
      }
      setShowIpoModal(false);
      setEditingIpo(null);
      await loadAdminData();
    } catch (err) {
      toast.error("Failed saving IPO: " + err.message);
    }
  };

  const handleDeleteIpo = async (ipo) => {
    const ok = await confirm({
      title: 'Remove IPO',
      message: `Remove "${ipo.company}" from the IPO catalog?`,
      confirmLabel: 'Remove IPO',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await deleteAdminIpo(ipo.id);
      await loadAdminData();
    } catch (err) {
      toast.error("Failed removing IPO: " + err.message);
    }
  };

  const handleQuickIpoStatus = async (ipo, nextStatus) => {
    try {
      await updateAdminIpo(ipo.id, { status: nextStatus });
      await loadAdminData();
    } catch (err) {
      toast.error("Failed updating IPO status: " + err.message);
    }
  };

  const handleApplicationDecision = async (applicationNo, nextStatus) => {
    try {
      await updateAdminIpoApplicationStatus(applicationNo, nextStatus);
      await loadAdminData();
    } catch (err) {
      toast.error("Failed updating application status: " + err.message);
    }
  };

  const handleDeleteAnnouncement = async (id) => {
    try {
      await deleteAnnouncement(id);
      await loadAdminData();
    } catch (err) {
      toast.error("Failed deleting announcement: " + err.message);
    }
  };

  const handleAnnounceSubmit = async (e) => {
    e.preventDefault();
    try {
      await createAnnouncement({
        title: annTitle,
        message: annMsg,
        category: annCat,
        severity: annSev
      });
      toast.success("Announcement published!");
      setShowAnnModal(false);
      setAnnTitle('');
      setAnnMsg('');
      await loadAdminData();
    } catch (err) {
      toast.error("Failed publishing announcement: " + err.message);
    }
  };

  if (authError) {
    return (
      <div className="max-w-xl mx-auto mt-12 glass-card p-8 rounded-3xl border border-rose-500/30 bg-rose-950/20 text-center space-y-3">
        <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-lg font-bold text-white">Administrator Access Only</h2>
        <p className="text-xs text-rose-300">{authError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      
      {/* Header Banner */}
      <div className="p-5 md:p-6 rounded-xl bg-[#111622] border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold font-mono bg-rose-500/15 text-rose-300 border border-rose-500/30 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> OPERATIONS &amp; GOVERNANCE DESK
              </span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#0b0e14] text-slate-400 border border-slate-800">
                Audit Protected
              </span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white">
              Platform Administration
            </h1>
            <p className="text-xs text-slate-400 max-w-2xl mt-1 leading-relaxed">
              Manage Indian IPO records, review investor accounts and wallet limits, audit simulated order books, and verify live system health.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAdminData}
              disabled={loading}
              className="text-xs font-mono px-3 py-1.5 rounded-lg bg-[#0b0e14] hover:bg-slate-800 text-slate-200 border border-slate-800 flex items-center gap-1.5 font-medium transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <span className="text-xs font-mono px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-2 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              {stats?.systemHealth || "ONLINE"}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      {serverHealth && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono ${
            serverHealth.env === 'production'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <span>
            {serverHealth.env === 'production'
              ? '✓ Production Mode Active'
              : '⚠ Server is running with NODE_ENV=' + (serverHealth.env || 'development') + ' — set NODE_ENV=production on Render to disable demo OTPs & enable HSTS.'}
          </span>
          <span className="text-[11px] opacity-90">
            DB: <strong>{serverHealth.db}</strong> • Reqs: <strong>{serverHealth.metrics?.totalRequests ?? 0}</strong> • Avg: <strong>{serverHealth.metrics?.avgLatencyMs ?? 0}ms</strong>
          </span>
        </div>
      )}

      <div className="flex items-center gap-1.5 border-b border-slate-800 pb-2 overflow-x-auto scrollbar-none">
        {[
          { id: 'STATS', label: 'System Stats', icon: Layers },
          { id: 'USERS', label: `Users (${users.length})`, icon: Users },
          { id: 'IPOS', label: `IPOs (${ipos.length})`, icon: Rocket },
          { id: 'IPO_APPS', label: `IPO Applications (${ipoApplications.length})`, icon: ClipboardList },
          { id: 'ORDERS', label: `Order Audit (${orders.length})`, icon: History },
          { id: 'ANNOUNCEMENTS', label: `Notices (${announcements.length})`, icon: Megaphone },
          { id: 'AUDIT', label: 'Audit Trail', icon: ShieldCheck },
          { id: 'HEALTH', label: 'System Check', icon: Activity }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === 'AUDIT') loadAuditLogs(auditFilter);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                activeTab === tab.id
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                  : 'text-slate-400 hover:text-slate-200 bg-[#111622] border border-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SYSTEM STATS */}
      {activeTab === 'STATS' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card p-5 rounded-2xl border border-white/10">
              <span className="text-xs text-slate-400 font-mono block">Registered Users</span>
              <span className="text-2xl font-black font-mono text-white mt-1 block">{stats.totalUsers}</span>
              <span className="text-[11px] text-cyan-400 mt-1 block">Active platform investors</span>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-white/10">
              <span className="text-xs text-slate-400 font-mono block">Executed Orders</span>
              <span className="text-2xl font-black font-mono text-white mt-1 block">{stats.totalOrders}</span>
              <span className="text-[11px] text-emerald-400 mt-1 block">Simulated equity trades</span>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-white/10">
              <span className="text-xs text-slate-400 font-mono block">Active SIPs Scheduled</span>
              <span className="text-2xl font-black font-mono text-purple-400 mt-1 block">{stats.totalSIPs}</span>
              <span className="text-[11px] text-purple-300 mt-1 block">Recurring installment plans</span>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-white/10">
              <span className="text-xs text-slate-400 font-mono block">IPO Applications Filed</span>
              <span className="text-2xl font-black font-mono text-amber-400 mt-1 block">{stats.totalIPOs}</span>
              <span className="text-[11px] text-amber-300 mt-1 block">ASBA mandate liens</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="glass-card p-6 rounded-2xl border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Platform Capital Flow</h3>
              <div className="text-3xl font-black font-mono text-emerald-400">{formatINR(stats.totalTurnover)}</div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Total aggregate transaction volume traded across all simulated user accounts in equities, mutual funds, and IPO bids.
              </p>
            </div>

            <div className="glass-card p-6 rounded-2xl border border-white/10 space-y-3">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">Market Coverage</h3>
              <div className="flex flex-wrap items-center gap-6 text-xs font-mono">
                <div>
                  <span className="text-slate-400 block">Open IPOs:</span>
                  <span className="text-base font-bold text-emerald-400">{stats.activeIposCount}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Upcoming IPOs:</span>
                  <span className="text-base font-bold text-cyan-400">{stats.upcomingIposCount ?? 0}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Closed IPOs:</span>
                  <span className="text-base font-bold text-amber-400">{stats.closedIposCount ?? 0}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Listed IPOs:</span>
                  <span className="text-base font-bold text-purple-400">{stats.listedIposCount}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Mutual Funds:</span>
                  <span className="text-base font-bold text-cyan-400">{stats.totalMutualFundsCount}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USERS MANAGEMENT */}
      {activeTab === 'USERS' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-white">Registered Investors ({users.length})</h3>
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search user by name, email or PAN..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="w-full bg-slate-900/80 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500"
              />
            </div>
          </div>

          <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[11px] border-b border-white/10">
                  <tr>
                    <th className="p-4">User</th>
                    <th className="p-4">Email</th>
                    <th className="p-4">PAN Number</th>
                    <th className="p-4">Role</th>
                    <th className="p-4">Wallet Balance</th>
                    <th className="p-4">Activity (Orders/SIP/IPO)</th>
                    <th className="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-mono">
                  {users
                    .filter(u => {
                      if (!userSearch.trim()) return true;
                      const q = userSearch.toLowerCase();
                      return (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q) || (u.pan || '').toLowerCase().includes(q);
                    })
                    .map((u) => (
                    <tr key={u.id} className="hover:bg-white/5 transition-colors">
                      <td className="p-4 font-sans font-bold text-white">{u.name}</td>
                      <td className="p-4 text-slate-300">{u.email}</td>
                      <td className="p-4 text-cyan-400 font-bold">{u.pan}</td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                          {u.role}
                        </span>
                      </td>
                      <td className="p-4 text-emerald-400 font-bold">{formatINR(u.availableBalance)}</td>
                      <td className="p-4 text-slate-400">{u.ordersCount} orders • {u.sipCount} SIPs • {u.ipoCount || 0} IPOs</td>
                      <td className="p-4 text-right">
                        <button
                          onClick={() => {
                            setBalanceModalUser(u);
                            setNewBalance(u.availableBalance);
                          }}
                          className="py-1 px-3 rounded-lg border border-white/10 hover:bg-white/10 text-cyan-400 text-xs font-sans font-semibold transition-colors"
                        >
                          Adjust Balance
                        </button>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-slate-400 font-sans">
                        No investor accounts registered yet. Users who sign up or log in will appear here.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MANAGE IPOS */}
      {activeTab === 'IPOS' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-white">Indian IPO Catalog Management ({ipos.length})</h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search IPO..."
                  value={ipoSearch}
                  onChange={(e) => setIpoSearch(e.target.value)}
                  className="bg-slate-900/80 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500"
                />
              </div>
              <select
                value={ipoStatusFilter}
                onChange={(e) => setIpoStatusFilter(e.target.value)}
                className="bg-slate-900/80 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono"
              >
                <option value="ALL">All Statuses</option>
                <option value="OPEN">OPEN</option>
                <option value="UPCOMING">UPCOMING</option>
                <option value="CLOSED">CLOSED</option>
                <option value="LISTED">LISTED</option>
              </select>
              <button
                onClick={() => {
                  setEditingIpo(null);
                  setIpoForm({
                    company: '', ipoName: '', symbol: '', logo: '🚀', issuePrice: '₹200 - ₹210', minPrice: 200, maxPrice: 210,
                    lotSize: 70, minInvestment: 14700, gmp: '+₹20.00', status: 'UPCOMING',
                    openDate: '18 Dec 2026', closeDate: '22 Dec 2026', listingDate: '28 Dec 2026', listingPrice: '',
                    issueSize: '₹1,200 Cr', freshIssue: '₹800 Cr', ofs: '₹400 Cr', description: ''
                  });
                  setShowIpoModal(true);
                }}
                className="py-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold transition-all flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Add New IPO
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ipos
              .filter(ipo => {
                if (ipoStatusFilter !== 'ALL' && ipo.status !== ipoStatusFilter) return false;
                if (ipoSearch.trim()) {
                  const q = ipoSearch.toLowerCase();
                  return ipo.company.toLowerCase().includes(q) || ipo.symbol.toLowerCase().includes(q);
                }
                return true;
              })
              .map((ipo) => (
              <div key={ipo.id} className="glass-card p-4 rounded-2xl border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold text-white text-xs block truncate">{ipo.company}</span>
                    <span className="text-[10px] font-mono text-slate-400">{ipo.symbol} • {ipo.openDate} – {ipo.closeDate}</span>
                  </div>
                  <select
                    value={ipo.status}
                    onChange={(e) => handleQuickIpoStatus(ipo, e.target.value)}
                    className={`px-2 py-1 rounded text-[10px] font-mono font-bold border bg-slate-950 ${
                      ipo.status === 'OPEN' ? 'border-emerald-500/40 text-emerald-300' :
                      ipo.status === 'LISTED' ? 'border-purple-500/40 text-purple-300' :
                      ipo.status === 'CLOSED' ? 'border-slate-500/40 text-slate-300' :
                      'border-cyan-500/40 text-cyan-300'
                    }`}
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="UPCOMING">UPCOMING</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="LISTED">LISTED</option>
                  </select>
                </div>
                <div className="text-xs text-slate-400 font-mono">
                  Price: {ipo.issuePrice} • Lot: {ipo.lotSize} • Issue: {ipo.issueSize}
                </div>
                <div className="pt-2 border-t border-white/10 flex justify-between items-center gap-2">
                  <button
                    onClick={() => handleDeleteIpo(ipo)}
                    className="py-1 px-2.5 rounded-lg border border-rose-500/20 hover:bg-rose-500/15 text-xs font-bold text-rose-400 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                  <button
                    onClick={() => {
                      setEditingIpo(ipo);
                      setIpoForm({ ...ipo, listingPrice: ipo.listingPrice || '' });
                      setShowIpoModal(true);
                    }}
                    className="py-1 px-3 rounded-lg border border-white/10 hover:bg-white/10 text-xs font-bold text-slate-200"
                  >
                    Edit Record
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3B: IPO APPLICATIONS ALLOTMENT */}
      {activeTab === 'IPO_APPS' && (
        <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[11px] border-b border-white/10">
                <tr>
                  <th className="p-4">App No</th>
                  <th className="p-4">Investor</th>
                  <th className="p-4">Company</th>
                  <th className="p-4">Lots / Amount</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Allotment Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {ipoApplications.map((appItem) => (
                  <tr key={appItem.applicationNo} className="hover:bg-white/5 transition-colors">
                    <td className="p-4 text-cyan-400 font-bold">{appItem.applicationNo}</td>
                    <td className="p-4 font-sans text-white">
                      {appItem.userName || 'Investor'}
                      <span className="block text-[10px] text-slate-400 font-mono">{appItem.userEmail}</span>
                    </td>
                    <td className="p-4 font-sans font-semibold text-slate-200">{appItem.company}</td>
                    <td className="p-4 text-emerald-400">{appItem.lots} Lot(s) • {formatINR(appItem.totalAmount)}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        appItem.status === 'ALLOTTED' ? 'bg-emerald-500/20 text-emerald-300' :
                        appItem.status === 'NOT_ALLOTTED' ? 'bg-rose-500/20 text-rose-300' :
                        'bg-amber-500/20 text-amber-300'
                      }`}>
                        {appItem.status}
                      </span>
                    </td>
                    <td className="p-4 text-right space-x-2">
                      <button
                        onClick={() => handleApplicationDecision(appItem.applicationNo, 'ALLOTTED')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-sans font-bold"
                      >
                        Allot
                      </button>
                      <button
                        onClick={() => handleApplicationDecision(appItem.applicationNo, 'NOT_ALLOTTED')}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-sans font-bold"
                      >
                        Refund
                      </button>
                    </td>
                  </tr>
                ))}
                {ipoApplications.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-10 text-center text-slate-400 font-sans">
                      No ASBA IPO applications submitted yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: ORDERS AUDIT */}
      {activeTab === 'ORDERS' && (
        <div className="glass-card rounded-2xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950/60 text-slate-400 font-mono uppercase text-[11px] border-b border-white/10">
                <tr>
                  <th className="p-4">Order ID</th>
                  <th className="p-4">Trader Name</th>
                  <th className="p-4">Symbol</th>
                  <th className="p-4">Type</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Quantity</th>
                  <th className="p-4">Price</th>
                  <th className="p-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {orders.map((o, idx) => (
                  <tr key={idx} className="hover:bg-white/5 transition-colors">
                    <td className="p-4 text-cyan-400">#ORD_{o.id || idx + 101}</td>
                    <td className="p-4 font-sans text-white">{o.userName || 'Investor'}</td>
                    <td className="p-4 font-bold text-slate-200">{o.symbol}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        o.type === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                      }`}>
                        {o.type}
                      </span>
                    </td>
                    <td className="p-4 text-slate-400">{o.order_category}</td>
                    <td className="p-4 text-slate-200">{o.qty}</td>
                    <td className="p-4 text-emerald-400 font-bold">{formatINR(o.price)}</td>
                    <td className="p-4 text-cyan-300 font-bold">{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: ANNOUNCEMENTS */}
      {activeTab === 'ANNOUNCEMENTS' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-bold text-white">Broadcast Platform Market Notices</h3>
            <button
              onClick={() => setShowAnnModal(true)}
              className="py-2 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold transition-all flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> Broadcast Announcement
            </button>
          </div>

          <div className="space-y-3">
            {announcements.map((a) => (
              <div key={a.id} className="p-4 rounded-2xl glass-card border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white text-xs">{a.title}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-slate-400">{a.date}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(a.id)}
                      className="text-rose-400 hover:text-rose-300 p-1 rounded hover:bg-rose-500/10"
                      title="Delete announcement"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{a.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: SYSTEM HEALTH CHECK & PERSONAL TESTING DASHBOARD */}
      {activeTab === 'HEALTH' && (
        <div className="space-y-6">
          <div className="glass-card p-6 rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-slate-900/90 via-cyan-950/20 to-slate-900/90 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  ADMIN PERSONAL SANDBOX
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Isolated from user metrics
                </span>
              </div>
              <h3 className="text-base font-bold text-white">
                Admin Personal Dashboard &amp; Feature Verification
              </h3>
              <p className="text-xs text-slate-300 max-w-2xl">
                Use your own isolated personal dashboard (₹5,00,000 test wallet) to test stock buying/selling, F&amp;O orders, IPO applications, mutual funds, SIPs, and wallet deposits without affecting any investor account.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onResetPersonalSandbox && (
                <button
                  type="button"
                  onClick={async () => {
                    await onResetPersonalSandbox();
                    await handleRunHealthCheck();
                  }}
                  className="px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Test Wallet
                </button>
              )}
              {onOpenPersonalDashboard && (
                <button
                  type="button"
                  onClick={onOpenPersonalDashboard}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-extrabold flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Personal Dashboard
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                Live Platform Diagnostics
                {healthReport?.overallStatus && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      healthReport.overallStatus === 'HEALTHY'
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {healthReport.overallStatus}
                  </span>
                )}
              </h3>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                {healthReport?.checkedAt
                  ? `Last verified: ${new Date(healthReport.checkedAt).toLocaleString('en-IN')}`
                  : 'Run diagnostics to verify database, market quotes, news RSS, and sandbox status.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunHealthCheck}
              disabled={healthLoading}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-colors self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
              {healthLoading ? 'Checking...' : 'Run System Check'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(healthReport?.checks || []).map((check) => {
              const badgeClass =
                check.status === 'OK'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  : check.status === 'WARN'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/30';
              return (
                <div
                  key={check.id}
                  className="p-4 rounded-2xl glass-card border border-white/10 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          check.status === 'OK'
                            ? 'text-emerald-400'
                            : check.status === 'WARN'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }`}
                      />
                      <span className="text-xs font-bold text-white">{check.name}</span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed break-words">{check.detail}</p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${badgeClass}`}>
                      {check.status}
                    </span>
                    {check.latencyMs > 0 && (
                      <div className="text-[10px] font-mono text-slate-400">{check.latencyMs} ms</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL: BALANCE ADJUSTMENT */}
      {balanceModalUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-card max-w-sm w-full rounded-3xl border border-white/20 p-6 space-y-4 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setBalanceModalUser(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-base font-bold text-white">Adjust Virtual Cash Balance</h3>
            <p className="text-xs text-slate-400">User: {balanceModalUser.name}</p>

            <form onSubmit={handleUpdateBalance} className="space-y-4">
              <div>
                <label className="text-xs text-slate-300 block mb-1">New Balance (₹)</label>
                <input
                  type="number"
                  step="1000"
                  value={newBalance}
                  onChange={(e) => setNewBalance(e.target.value)}
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-xs font-mono font-bold text-white"
                  required
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-cyan-500 hover:bg-cyan-400 text-black font-bold text-xs rounded-xl"
              >
                Update Wallet
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ANNOUNCEMENT */}
      {showAnnModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-card max-w-md w-full rounded-3xl border border-white/20 p-6 space-y-4 relative animate-in fade-in zoom-in-95 duration-200">
            <button
              onClick={() => setShowAnnModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-base font-bold text-white">Create Platform Announcement</h3>

            <form onSubmit={handleAnnounceSubmit} className="space-y-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Headline</label>
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Special Muhurat Trading Session Scheduled"
                  required
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 block mb-1">Notice Content</label>
                <textarea
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                  placeholder="Details for investor notice..."
                  rows="3"
                  required
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-4 py-2 text-xs text-white"
                ></textarea>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl"
              >
                Publish Notice Broadcast
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB: SECURITY AUDIT TRAIL */}
      {activeTab === 'AUDIT' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">Security &amp; Financial Audit Trail</h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-blue-500/15 text-blue-300 border border-blue-500/30">
                {auditSource}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={auditFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  setAuditFilter(next);
                  loadAuditLogs(next);
                }}
                className="bg-slate-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono"
              >
                <option value="ALL">All Actions</option>
                <option value="RAZORPAY_CREDIT">RAZORPAY_CREDIT</option>
                <option value="TRIGGER_CREATED">TRIGGER_CREATED</option>
                <option value="TRIGGER_EXECUTED">TRIGGER_EXECUTED</option>
                <option value="TRIGGER_CANCELLED">TRIGGER_CANCELLED</option>
              </select>
              <button
                type="button"
                onClick={() => loadAuditLogs(auditFilter)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-semibold flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
              <button
                type="button"
                onClick={() =>
                  exportRowsToCsv(
                    'finnexa-audit-logs.csv',
                    [
                      { label: 'Timestamp', key: 'created_at' },
                      { label: 'Action', key: 'action' },
                      { label: 'User ID', key: 'user_id' },
                      { label: 'Entity', key: 'entity_type' },
                      { label: 'Entity ID', key: 'entity_id' },
                      { label: 'IP Address', key: 'ip_address' }
                    ],
                    auditLogs
                  )
                }
                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold"
              >
                Export CSV
              </button>
            </div>
          </div>

          <div className="glass-card rounded-2xl border border-white/10 overflow-x-auto">
            {auditLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 font-mono">Loading audit events...</div>
            ) : auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No audit events recorded yet.</div>
            ) : (
              <table className="w-full text-xs text-left font-mono">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Time</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">User</th>
                    <th className="p-3">Entity</th>
                    <th className="p-3">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {auditLogs.map((log, i) => (
                    <tr key={log.id || i} className="hover:bg-white/5">
                      <td className="p-3 text-slate-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-cyan-300 font-bold">{log.action}</td>
                      <td className="p-3 text-slate-200">{log.user_id ?? '—'}</td>
                      <td className="p-3 text-slate-300">{log.entity_type ? `${log.entity_type}:${log.entity_id || ''}` : '—'}</td>
                      <td className="p-3 text-slate-400">{log.ip_address || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT IPO */}
      {showIpoModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="glass-card max-w-2xl w-full rounded-3xl border border-white/20 p-6 space-y-4 relative my-8">
            <button
              onClick={() => setShowIpoModal(false)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="text-base font-bold text-white">
              {editingIpo ? `Edit IPO: ${editingIpo.company}` : 'Add New Indian IPO'}
            </h3>

            <form onSubmit={handleIpoSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-slate-300 block mb-1">Company Name</label>
                  <input
                    type="text"
                    required
                    value={ipoForm.company}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, company: e.target.value }))}
                    placeholder="e.g. Boat (Imagine Marketing Ltd)"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">NSE/BSE Symbol</label>
                  <input
                    type="text"
                    required
                    value={ipoForm.symbol}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, symbol: e.target.value.toUpperCase() }))}
                    placeholder="e.g. BOAT"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Status</label>
                  <select
                    value={ipoForm.status}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, status: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="UPCOMING">UPCOMING</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="LISTED">LISTED</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Min Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={ipoForm.minPrice}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, minPrice: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Max Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={ipoForm.maxPrice}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, maxPrice: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Lot Size</label>
                  <input
                    type="number"
                    required
                    value={ipoForm.lotSize}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, lotSize: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Open Date</label>
                  <input
                    type="text"
                    required
                    value={ipoForm.openDate}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, openDate: e.target.value }))}
                    placeholder="18 Dec 2026"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Close Date</label>
                  <input
                    type="text"
                    required
                    value={ipoForm.closeDate}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, closeDate: e.target.value }))}
                    placeholder="22 Dec 2026"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Listing Date</label>
                  <input
                    type="text"
                    required
                    value={ipoForm.listingDate}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, listingDate: e.target.value }))}
                    placeholder="28 Dec 2026"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-slate-300 block mb-1">Issue Size</label>
                  <input
                    type="text"
                    value={ipoForm.issueSize}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, issueSize: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Estimated GMP</label>
                  <input
                    type="text"
                    value={ipoForm.gmp}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, gmp: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Listing Price (if Listed)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={ipoForm.listingPrice || ''}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, listingPrice: e.target.value }))}
                    placeholder="Optional"
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-300 block mb-1">Icon / Emoji</label>
                  <input
                    type="text"
                    value={ipoForm.logo || '🚀'}
                    onChange={(e) => setIpoForm(prev => ({ ...prev, logo: e.target.value }))}
                    className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white text-center"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 block mb-1">Description</label>
                <textarea
                  rows="2"
                  value={ipoForm.description || ''}
                  onChange={(e) => setIpoForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Brief company overview..."
                  className="w-full bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs rounded-xl"
              >
                {editingIpo ? 'Save IPO Changes' : 'Create IPO Listing'}
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
