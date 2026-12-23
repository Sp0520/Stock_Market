import { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from 'lucide-react';

const ToastContext = createContext({
  toast: {
    success: () => {},
    error: () => {},
    info: () => {},
    warning: () => {}
  }
});

const STYLES = {
  success: {
    border: 'border-emerald-500/40',
    bg: 'bg-[#0f1c18]/95',
    text: 'text-emerald-300',
    Icon: CheckCircle2
  },
  error: {
    border: 'border-rose-500/40',
    bg: 'bg-[#1f1015]/95',
    text: 'text-rose-300',
    Icon: XCircle
  },
  warning: {
    border: 'border-amber-500/40',
    bg: 'bg-[#1f190e]/95',
    text: 'text-amber-300',
    Icon: AlertTriangle
  },
  info: {
    border: 'border-blue-500/40',
    bg: 'bg-[#0f1624]/95',
    text: 'text-blue-300',
    Icon: Info
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const remove = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type, message, durationMs = 4000) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, type, message: String(message || '') }]);
      if (durationMs > 0) {
        setTimeout(() => remove(id), durationMs);
      }
    },
    [remove]
  );

  const toast = {
    success: (msg, ms) => push('success', msg, ms),
    error: (msg, ms) => push('error', msg, ms),
    warning: (msg, ms) => push('warning', msg, ms),
    info: (msg, ms) => push('info', msg, ms)
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        className="fixed bottom-20 lg:bottom-5 right-4 z-[9999] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        aria-live="polite"
      >
        {toasts.map(({ id, type, message }) => {
          const style = STYLES[type] || STYLES.info;
          const Icon = style.Icon;
          return (
            <div
              key={id}
              className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border ${style.border} ${style.bg} backdrop-blur-md shadow-xl text-xs text-slate-100`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.text}`} />
              <span className="flex-1 leading-relaxed">{message}</span>
              <button
                type="button"
                onClick={() => remove(id)}
                className="text-slate-400 hover:text-white transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext).toast;
}
