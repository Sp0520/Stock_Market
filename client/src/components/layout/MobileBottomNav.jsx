import React from 'react';
import { Home, TrendingUp, CandlestickChart, Layers, Wallet } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';

const MOBILE_NAV_ITEMS = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'markets', label: 'Markets', icon: TrendingUp },
  { id: 'stocks', label: 'Stocks', icon: CandlestickChart },
  { id: 'fno', label: 'F&O', icon: Layers },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
];

/**
 * Sticky bottom navigation bar for mobile & small tablet viewports.
 * Provides thumb-friendly access to core trading workflows.
 */
const MobileBottomNav = ({ activeTab, setActiveTab }) => {
  const { t } = useLanguage();
  return (
    <nav
      aria-label="Mobile navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#05070D]/95 backdrop-blur-xl border-t border-white/10 pb-safe shadow-[0_-8px_30px_rgba(0,0,0,0.6)]"
    >
      <div className="grid grid-cols-5 h-16 px-1">
        {MOBILE_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative flex flex-col items-center justify-center gap-1 transition-all duration-150 active:scale-95 ${
                isActive ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 w-8 h-0.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#00d4ff]" />
              )}
              <Icon className={`w-5 h-5 ${isActive ? 'drop-shadow-[0_0_8px_rgba(34,211,238,0.5)]' : ''}`} />
              <span className={`text-[10px] tracking-tight ${isActive ? 'font-bold text-white' : 'font-medium'}`}>
                {id === 'dashboard' ? t('nav_home') : t(`nav_${id}`) !== `nav_${id}` ? t(`nav_${id}`) : label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
