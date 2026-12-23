import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

const ConfirmContext = createContext({
  confirm: async () => false
});

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((optionsOrMessage) => {
    const opts =
      typeof optionsOrMessage === 'string'
        ? { message: optionsOrMessage }
        : optionsOrMessage || {};

    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        title: opts.title || 'Confirm Action',
        message: opts.message || 'Are you sure you want to continue?',
        confirmLabel: opts.confirmLabel || 'Confirm',
        cancelLabel: opts.cancelLabel || 'Cancel',
        variant: opts.variant || 'danger'
      });
    });
  }, []);

  const isDanger = dialog?.variant === 'danger';

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => closeWith(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#111622] border border-slate-700/80 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                    isDanger
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                      : 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                  }`}
                >
                  {isDanger ? <AlertTriangle className="w-4.5 h-4.5" /> : <HelpCircle className="w-4.5 h-4.5" />}
                </div>
                <h3 className="text-sm font-bold text-white">{dialog.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="text-slate-400 hover:text-white transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
              {dialog.message}
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 transition-colors"
              >
                {dialog.cancelLabel}
              </button>
              <button
                type="button"
                onClick={() => closeWith(true)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors ${
                  isDanger
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  return useContext(ConfirmContext).confirm;
}
