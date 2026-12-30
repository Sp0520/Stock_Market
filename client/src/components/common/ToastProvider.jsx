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
    border: 'border-emerald-300',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    body: 'text-emerald-950',
    Icon: CheckCircle2
  },
  error: {
    border: 'border-red-300',
    bg: 'bg-red-50',
    text: 'text-red-700',
    body: 'text-red-950',
    Icon: XCircle
  },
  warning: {
    border: 'border-amber-300',
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    body: 'text-amber-950',
    Icon: AlertTriangle
  },
  info: {
    border: 'border-slate-300',
    bg: 'bg-white',
    text: 'text-[#047857]',
    body: 'text-slate-900',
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
              className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border ${style.border} ${style.bg} shadow-lg text-xs ${style.body}`}
            >
              <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${style.text}`} />
              <span className="flex-1 leading-relaxed font-medium">{message}</span>
              <button
                type="button"
                onClick={() => remove(id)}
                className="text-slate-500 hover:text-slate-900 transition-colors shrink-0"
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
