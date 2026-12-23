import { useState, useEffect } from 'react';
import { getStockDomain } from '../../data/stockLogos.js';
import { getApiBaseUrl } from '../../services/api/core.js';

const resolveLogoSrc = (cleanSymbol) => {
  if (!cleanSymbol || cleanSymbol === 'IN') return null;
  const domain = getStockDomain(cleanSymbol);
  const logoDevKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_LOGO_DEV_KEY
      ? String(import.meta.env.VITE_LOGO_DEV_KEY).trim()
      : '';
  if (logoDevKey && domain) {
    return `https://img.logo.dev/${domain}?token=${encodeURIComponent(logoDevKey)}&size=128&format=png`;
  }
  // Request logo for EVERY listed NSE/BSE stock through our cached proxy
  // (curated 300+ allowlist + dynamic Clearbit discovery for all 5,400+ unique companies / 7,948 listings; safe monogram fallback on 404)
  return `${getApiBaseUrl()}/logo/${encodeURIComponent(cleanSymbol)}`;
};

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
 * Hybrid Groww/TradingView-style stock avatar:
 * 1. Displays the real company logo for all 5,400+ unique listed NSE/BSE companies
 *    (7,948 exchange listings) via our cached proxy (300+ curated domains + dynamic discovery)
 * 2. Automatically falls back to a crisp color-hashed monogram if unmapped,
 *    offline, blocked, or low-resolution (<12px). Zero broken image icons ever.
 */
export function StockAvatar({ symbol = 'IN', name = '', size = 'md' }) {
  const clean = String(symbol || 'IN')
    .toUpperCase()
    .replace(/\.NS$|\.BO$/i, '')
    .trim();
  const initials = clean.slice(0, 2) || 'IN';
  const gradient = PALETTES[hashSymbol(clean)];
  const logoUrl = resolveLogoSrc(clean);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const dims =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg text-[10px]'
      : size === 'lg'
        ? 'w-11 h-11 rounded-2xl text-sm'
        : 'w-9 h-9 rounded-xl text-xs';

  const padClass = size === 'sm' ? 'p-1' : 'p-1.5';

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} ${padClass} shrink-0 bg-white flex items-center justify-center shadow-sm ring-1 ring-slate-200/80 overflow-hidden`}
        title={name || clean}
      >
        <img
          src={logoUrl}
          alt={`${clean} logo`}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          onLoad={(e) => {
            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalWidth < 12) {
              setImgFailed(true);
            }
          }}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 bg-gradient-to-br ${gradient} flex items-center justify-center text-white font-bold font-mono shadow-sm ring-1 ring-white/15`}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}
