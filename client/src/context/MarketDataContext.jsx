import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { getApiBaseUrl } from '../services/api.js';
import { useToast } from '../components/common/ToastProvider.jsx';

const ALERTS_STORAGE_KEY = 'finnexa_price_alerts';

const normalizeSym = (s) => String(s || '').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim();

const loadStoredAlerts = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(ALERTS_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

const MarketDataContext = createContext({
  connected: false,
  dataMode: 'OFFLINE',
  marketStatus: null,
  indices: null,
  stocksMap: {},
  lastUpdated: null,
  getLiveQuote: () => null,
  alerts: [],
  liveTriggers: [],
  liveSipEvents: [],
  addAlert: () => {},
  removeAlert: () => {}
});

export function MarketDataProvider({ enabled = true, children }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [state, setState] = useState({
    connected: false,
    dataMode: 'OFFLINE',
    marketStatus: null,
    indices: null,
    stocksMap: {},
    lastUpdated: null
  });

  const [alerts, setAlerts] = useState(loadStoredAlerts);
  const [liveTriggers, setLiveTriggers] = useState([]);
  const [liveSipEvents, setLiveSipEvents] = useState([]);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  const persistAlerts = useCallback((next) => {
    setAlerts(next);
    try {
      localStorage.setItem(ALERTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  const addAlert = useCallback(
    ({ symbol, condition, targetPrice }) => {
      const sym = normalizeSym(symbol);
      const price = Number(targetPrice);
      const cond = condition === 'BELOW' ? 'BELOW' : 'ABOVE';
      if (!sym || !Number.isFinite(price) || price <= 0) return null;

      const alert = {
        id: `ALR_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        symbol: sym,
        condition: cond,
        targetPrice: Number(price.toFixed(2)),
        triggered: false,
        createdAt: new Date().toISOString()
      };
      persistAlerts([alert, ...alertsRef.current]);
      return alert;
    },
    [persistAlerts]
  );

  const removeAlert = useCallback(
    (id) => {
      persistAlerts(alertsRef.current.filter((a) => a.id !== id));
    },
    [persistAlerts]
  );

  // Evaluate active price alerts whenever a new tick map arrives
  const evaluateAlerts = useCallback(
    (stocksMap) => {
      const current = alertsRef.current;
      if (!current.length) return;
      let changed = false;
      const next = current.map((alert) => {
        if (alert.triggered) return alert;
        const quote = stocksMap[normalizeSym(alert.symbol)];
        if (!quote || typeof quote.price !== 'number') return alert;

        const hit =
          (alert.condition === 'ABOVE' && quote.price >= alert.targetPrice) ||
          (alert.condition === 'BELOW' && quote.price <= alert.targetPrice);

        if (hit) {
          changed = true;
          toastRef.current?.warning(
            `Price Alert: ${alert.symbol} hit ₹${quote.price.toLocaleString('en-IN')} (${alert.condition} ₹${alert.targetPrice.toLocaleString('en-IN')})`,
            6500
          );
          return { ...alert, triggered: true, triggeredPrice: quote.price, triggeredAt: new Date().toISOString() };
        }
        return alert;
      });
      if (changed) persistAlerts(next);
    },
    [persistAlerts]
  );

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;

    let es = null;
    try {
      const token = (() => {
        try {
          return localStorage.getItem('authToken') || '';
        } catch {
          return '';
        }
      })();
      const qs = token ? `?token=${encodeURIComponent(token)}` : '';
      es = new EventSource(`${getApiBaseUrl()}/stream/market${qs}`);

      es.addEventListener('trigger', (event) => {
        try {
          const order = JSON.parse(event.data);
          if (!order?.id) return;
          setLiveTriggers((prev) => [order, ...prev.filter((t) => t.id !== order.id)].slice(0, 20));
          toastRef.current?.success(
            `${order.triggerType || 'GTT'} ${order.side} Triggered: ${order.symbol} @ ₹${Number(order.triggeredPrice || order.triggerPrice).toLocaleString('en-IN')}`,
            6500
          );
        } catch {
          // ignore malformed trigger payload
        }
      });

      es.addEventListener('sip', (event) => {
        try {
          const ev = JSON.parse(event.data);
          if (!ev?.sipCode) return;
          setLiveSipEvents((prev) => [ev, ...prev.filter((s) => `${s.sipCode}_${s.nextInstallmentDate}` !== `${ev.sipCode}_${ev.nextInstallmentDate}`)].slice(0, 20));
          toastRef.current?.info(
            `Auto-SIP Executed: ${ev.sipCode} — ₹${Number(ev.amount || 0).toLocaleString('en-IN')} invested in ${ev.fundName}`,
            6500
          );
        } catch {
          // ignore malformed sip payload
        }
      });

      es.addEventListener('tick', (event) => {
        try {
          const payload = JSON.parse(event.data);
          const stocksMap = {};
          if (Array.isArray(payload.stocks)) {
            for (const s of payload.stocks) {
              stocksMap[normalizeSym(s.symbol)] = s;
            }
          }
          setState({
            connected: true,
            dataMode: payload.dataMode || 'SIMULATED',
            marketStatus: payload.marketStatus || null,
            indices: payload.indices || null,
            stocksMap,
            lastUpdated: payload.timestamp || new Date().toISOString()
          });
          evaluateAlerts(stocksMap);
        } catch {
          // ignore malformed tick
        }
      });

      es.onerror = () => {
        setState((prev) => ({ ...prev, connected: false }));
      };
    } catch {
      return undefined;
    }

    return () => {
      if (es) es.close();
    };
  }, [enabled, evaluateAlerts]);

  const getLiveQuote = useCallback(
    (symbol) => state.stocksMap[normalizeSym(symbol)] || null,
    [state.stocksMap]
  );

  const value = useMemo(
    () => ({
      ...state,
      getLiveQuote,
      alerts,
      liveTriggers,
      liveSipEvents,
      addAlert,
      removeAlert
    }),
    [state, getLiveQuote, alerts, liveTriggers, liveSipEvents, addAlert, removeAlert]
  );

  return (
    <MarketDataContext.Provider value={value}>
      {children}
    </MarketDataContext.Provider>
  );
}

export function useMarketData() {
  return useContext(MarketDataContext);
}
