import { useState, useEffect, useRef } from 'react';
import { Bell, CheckCheck, Megaphone, Target, TrendingUp } from 'lucide-react';
import { useMarketData } from '../../context/MarketDataContext.jsx';
import { fetchAnnouncements } from '../../services/api.js';
import { fetchTriggerOrders } from '../../services/phase2Api.js';
import { formatINR } from '../../utils/formatters.js';
import { requestBrowserNotificationPermission } from '../../utils/browserNotify.js';

const READ_KEY = 'finnexa_notif_read_ids';

const loadReadIds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(READ_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
};

export function NotificationCenter({ onNavigate }) {
  const { alerts, liveTriggers, liveSipEvents } = useMarketData();
  const [open, setOpen] = useState(false);
  const [announcements, setAnnouncements] = useState([]);
  const [triggers, setTriggers] = useState([]);
  const [readIds, setReadIds] = useState(loadReadIds);
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const containerRef = useRef(null);

  useEffect(() => {
    const loadFeed = async () => {
      try {
        const anns = await fetchAnnouncements().catch(() => []);
        setAnnouncements(Array.isArray(anns) ? anns.slice(0, 5) : []);
      } catch {}
      try {
        const trgs = await fetchTriggerOrders().catch(() => []);
        setTriggers(Array.isArray(trgs) ? trgs.filter((t) => t.status === 'TRIGGERED').slice(0, 5) : []);
      } catch {}
    };
    loadFeed();
  }, [open]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const triggeredAlerts = (alerts || []).filter((a) => a.triggered);
  const mergedTriggers = [];
  const seenTriggerIds = new Set();
  for (const t of [...(liveTriggers || []), ...(triggers || [])]) {
    if (t?.id && !seenTriggerIds.has(t.id)) {
      seenTriggerIds.add(t.id);
      mergedTriggers.push(t);
    }
  }

  const items = [
    ...triggeredAlerts.map((a) => ({
      id: `alert_${a.id}`,
      kind: 'ALERT',
      title: `Price Alert: ${a.symbol}`,
      body: `Crossed ${a.condition === 'ABOVE' ? '≥' : '≤'} ${formatINR(a.targetPrice)} (hit ${formatINR(a.triggeredPrice || a.targetPrice)})`,
      targetTab: 'watchlist'
    })),
    ...mergedTriggers.map((t) => ({
      id: `trg_${t.id}`,
      kind: 'TRIGGER',
      title: `${t.triggerType} ${t.side}: ${t.symbol}${t.executionStatus === 'EXECUTED' ? ' • Executed' : ''}`,
      body: `${t.qty} shares triggered @ ${formatINR(t.triggeredPrice || t.triggerPrice)}${t.executionMessage ? ` — ${t.executionMessage}` : ''}`,
      targetTab: 'orders'
    })),
    ...(liveSipEvents || []).map((s) => ({
      id: `sip_${s.sipCode}_${s.nextInstallmentDate}`,
      kind: 'TRIGGER',
      title: `Auto-SIP: ${s.sipCode}`,
      body: `${formatINR(s.amount)} allocated (${s.units} units @ NAV ₹${s.nav})`,
      targetTab: 'sip'
    })),
    ...announcements.map((n) => ({
      id: `ann_${n.id}`,
      kind: 'NOTICE',
      title: n.title || 'Market Notice',
      body: n.message || '',
      targetTab: 'news'
    }))
  ];

  const unreadCount = items.filter((item) => !readIds.has(item.id)).length;

  const markAllRead = () => {
    const next = new Set([...readIds, ...items.map((i) => i.id)]);
    setReadIds(next);
    try {
      localStorage.setItem(READ_KEY, JSON.stringify(Array.from(next).slice(-200)));
    } catch {}
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-[#111622] border border-slate-700/80 shadow-2xl z-[100] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 gap-2">
            <span className="text-xs font-bold text-white">Notifications ({unreadCount} unread)</span>
            <div className="flex items-center gap-2">
              {notifPerm === 'default' && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await requestBrowserNotificationPermission();
                    setNotifPerm(res);
                  }}
                  className="text-[10px] font-semibold text-amber-300 hover:text-amber-200"
                >
                  Enable Alerts
                </button>
              )}
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-400 hover:text-cyan-300"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-800/70">
            {items.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">All caught up — no notifications yet.</div>
            ) : (
              items.map((item) => {
                const isUnread = !readIds.has(item.id);
                const Icon = item.kind === 'ALERT' ? TrendingUp : item.kind === 'TRIGGER' ? Target : Megaphone;
                const tone =
                  item.kind === 'ALERT' ? 'text-amber-400' : item.kind === 'TRIGGER' ? 'text-emerald-400' : 'text-blue-400';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const next = new Set(readIds);
                      next.add(item.id);
                      setReadIds(next);
                      setOpen(false);
                      if (onNavigate) onNavigate(item.targetTab);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-2.5 hover:bg-slate-800/50 transition-colors ${
                      isUnread ? 'bg-blue-500/5' : ''
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white truncate">{item.title}</span>
                        {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{item.body}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
