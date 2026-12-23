const PALETTES = [
  'from-blue-600 to-cyan-500',
  'from-emerald-600 to-teal-500',
  'from-violet-600 to-fuchsia-500',
  'from-amber-500 to-orange-500',
  'from-rose-600 to-pink-500',
  'from-indigo-600 to-sky-500'
];

function hashSymbol(symbol) {
  const s = String(symbol || 'IN').toUpperCase();
  let hash = 0;
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return hash % PALETTES.length;
}

/**
 * Deterministic color-hashed monogram badge for any NSE/BSE ticker symbol.
 */
export function StockAvatar({ symbol = 'IN', size = 'md' }) {
  const clean = String(symbol || 'IN')
    .toUpperCase()
    .replace(/\.NS$|\.BO$/i, '')
    .trim();
  const initials = clean.slice(0, 2) || 'IN';
  const gradient = PALETTES[hashSymbol(clean)];

  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg text-[10px]'
      : size === 'lg'
        ? 'w-11 h-11 rounded-2xl text-sm'
        : 'w-9 h-9 rounded-xl text-xs';

  return (
    <div
      className={`${dims} shrink-0 bg-gradient-to-br ${gradient} flex items-center justify-center text-white font-bold font-mono shadow-sm ring-1 ring-white/15`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
