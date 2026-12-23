import { Inbox } from 'lucide-react';

/**
 * Actionable empty state replacing bare "No items yet" text lines.
 */
export function EmptyState({
  icon: Icon = Inbox,
  title = 'Nothing here yet',
  description = 'Get started by exploring markets or creating your first entry.',
  actionLabel = null,
  onAction = null
}) {
  return (
    <div className="py-10 px-6 flex flex-col items-center justify-center text-center space-y-3 rounded-2xl border border-dashed border-slate-700/70 bg-slate-950/30">
      <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
        <Icon className="w-5 h-5" />
      </div>
      <div className="space-y-1 max-w-sm">
        <h4 className="text-sm font-bold text-white">{title}</h4>
        <p className="text-xs text-slate-400 leading-relaxed">{description}</p>
      </div>
      {actionLabel && typeof onAction === 'function' && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors shadow-lg shadow-blue-600/20"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
