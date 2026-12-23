/**
 * Reusable shimmer skeleton loader matching both Dark and Light FinNexa themes.
 */
export function SkeletonLoader({ variant = 'cards', count = 6 }) {
  if (variant === 'table') {
    return (
      <div className="glass-card rounded-2xl p-4 space-y-3" aria-busy="true" aria-label="Loading table">
        <div className="skeleton h-8 w-full" />
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full" />
        ))}
      </div>
    );
  }

  if (variant === 'dashboard') {
    return (
      <div className="space-y-5 max-w-7xl mx-auto" aria-busy="true" aria-label="Loading dashboard">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24 w-full" />
          ))}
        </div>
        <div className="skeleton h-32 w-full" />
        <div className="skeleton h-64 w-full" />
      </div>
    );
  }

  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
      aria-busy="true"
      aria-label="Loading cards"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className="skeleton w-10 h-10 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-3 w-36" />
            </div>
          </div>
          <div className="flex items-end justify-between">
            <div className="skeleton h-6 w-28" />
            <div className="skeleton h-7 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}
