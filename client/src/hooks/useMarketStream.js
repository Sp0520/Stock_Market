import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../services/api.js';

/**
 * Subscribes to the backend Server-Sent Events (SSE) market tick stream.
 * Silently falls back to disconnected state when offline or running in static mode.
 */
export function useMarketStream(enabled = true) {
  const [streamState, setStreamState] = useState({
    connected: false,
    dataMode: 'OFFLINE',
    marketStatus: null,
    indices: null,
    stocks: null,
    lastUpdated: null
  });

  useEffect(() => {
    if (!enabled || typeof EventSource === 'undefined') return undefined;

    let es = null;

    const closeStream = () => {
      if (es) {
        es.close();
        es = null;
      }
    };

    const openStream = () => {
      if (es || (typeof document !== 'undefined' && document.hidden)) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const url = `${getApiBaseUrl()}/stream/market`;
        es = new EventSource(url);

        es.addEventListener('tick', (event) => {
          try {
            const payload = JSON.parse(event.data);
            setStreamState({
              connected: true,
              dataMode: payload.dataMode || 'SIMULATED',
              marketStatus: payload.marketStatus || null,
              indices: payload.indices || null,
              stocks: payload.stocks || null,
              lastUpdated: payload.timestamp || new Date().toISOString()
            });
          } catch {
            // ignore malformed tick
          }
        });

        es.onerror = () => {
          setStreamState((prev) => ({ ...prev, connected: false }));
        };
      } catch {
        closeStream();
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        closeStream();
        setStreamState((prev) => ({ ...prev, connected: false }));
      } else {
        openStream();
      }
    };

    const handleOffline = () => {
      closeStream();
      setStreamState((prev) => ({ ...prev, connected: false, dataMode: 'OFFLINE' }));
    };

    const handleOnline = () => {
      openStream();
    };

    openStream();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      closeStream();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [enabled]);

  return streamState;
}
