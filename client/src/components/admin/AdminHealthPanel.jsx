import { Activity, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';

/**
 * Reusable Admin System & Security Health Check panel.
 * Displays MySQL, quote feed, JWT_SECRET/ENCRYPTION_KEY persistence, and directory status.
 */
export function AdminHealthPanel({ healthReport, healthLoading, onRefresh }) {
  const checks = Array.isArray(healthReport?.checks) ? healthReport.checks : [];
  const overall = healthReport?.overallStatus || 'UNKNOWN';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            Live Infrastructure &amp; Secret Checks
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Overall status:{' '}
            <strong className={overall === 'OK' ? 'text-emerald-400' : 'text-amber-300'}>{overall}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={healthLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-bold transition-colors disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
          {healthLoading ? 'Running Checks...' : 'Run Health Check'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {checks.map((check) => {
          const isOk = check.status === 'OK';
          return (
            <div
              key={check.id}
              className={`p-4 rounded-xl border flex items-start gap-3 ${
                isOk
                  ? 'bg-emerald-500/5 border-emerald-500/25'
                  : 'bg-amber-500/5 border-amber-500/30'
              }`}
            >
              {isOk ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{check.name}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold ${
                      isOk ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {check.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">{check.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
