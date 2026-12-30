import React from 'react';
import { Home, CandlestickChart, Layers, Briefcase, Receipt } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';

const MOBILE_NAV_ITEMS = [
  { id: 'dashboard', label: 'Home', icon: Home },
  { id: 'stocks', label: 'Stocks', icon: CandlestickChart },
  { id: 'fno', label: 'F&O', icon: Layers },
  { id: 'portfolio', label: 'Portfolio', icon: Briefcase },
  { id: 'orders', label: 'Orders', icon: Receipt },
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
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#05070D]/95 backdrop-blur-xl border-t border-slate-800 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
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
                isActive ? 'text-[#047857]' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#047857]" />
              )}
              <Icon className="w-5 h-5" />
              <span className={`text-[10px] tracking-tight ${isActive ? 'font-bold text-[#047857]' : 'font-medium'}`}>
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
