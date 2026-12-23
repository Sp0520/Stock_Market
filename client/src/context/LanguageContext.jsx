import { createContext, useContext, useState } from 'react';

const LANG_KEY = 'finnexa_lang';

export const TRANSLATIONS = {
  en: {
    quickJump: 'Quick Jump / Search',
    light: 'LIGHT',
    dark: 'DARK',
    liveSse: 'LIVE SSE',
    fallback: 'FALLBACK',
    chartTerminal: 'Chart Terminal',
    quickOrderPad: 'Quick Order Pad',
    signInToTrade: 'Sign In to Trade',
    kycVerified: 'KYC: Verified',
    logout: 'Logout',
    ownerConsole: 'OWNER CONSOLE',
    loadingModule: 'Loading module...',
    nav_dashboard: 'Dashboard',
    nav_markets: 'Markets',
    nav_stocks: 'Stocks',
    nav_fno: 'F&O',
    nav_wallet: 'Wallet & Broker',
    nav_portfolio: 'Portfolio',
    nav_orders: 'Orders',
    nav_more: 'More',
    nav_home: 'Home'
  },
  hi: {
    quickJump: 'खोजें / जाएँ',
    light: 'लाइट',
    dark: 'डार्क',
    liveSse: 'लाइव स्ट्रीम',
    fallback: 'ऑफ़लाइन',
    chartTerminal: 'चार्ट टर्मिनल',
    quickOrderPad: 'त्वरित ऑर्डर',
    signInToTrade: 'ट्रेड के लिए लॉगिन',
    kycVerified: 'केवाईसी: सत्यापित',
    logout: 'लॉग आउट',
    ownerConsole: 'ओनर कंसोल',
    loadingModule: 'मॉड्यूल लोड हो रहा है...',
    nav_dashboard: 'डैशबोर्ड',
    nav_markets: 'बाज़ार',
    nav_stocks: 'शेयर',
    nav_fno: 'एफएंडओ',
    nav_wallet: 'वॉलेट और ब्रोकर',
    nav_portfolio: 'पोर्टफोलियो',
    nav_orders: 'ऑर्डर',
    nav_more: 'अधिक',
    nav_home: 'होम'
  },
  gu: {
    quickJump: 'શોધો / જાઓ',
    light: 'લાઇટ',
    dark: 'ડાર્ક',
    liveSse: 'લાઇવ સ્ટ્રીમ',
    fallback: 'ઓફલાઇન',
    chartTerminal: 'ચાર્ટ ટર્મિનલ',
    quickOrderPad: 'ઝડપી ઓર્ડર',
    signInToTrade: 'ટ્રેડ માટે લોગિન',
    kycVerified: 'કેવાયસી: ચકાસાયેલ',
    logout: 'લોગ આઉટ',
    ownerConsole: 'ઓનર કન્સોલ',
    loadingModule: 'મોડ્યુલ લોડ થઈ રહ્યું છે...',
    nav_dashboard: 'ડેશબોર્ડ',
    nav_markets: 'બજાર',
    nav_stocks: 'શેર',
    nav_fno: 'એફએન્ડઓ',
    nav_wallet: 'વોલેટ અને બ્રોકર',
    nav_portfolio: 'પોર્ટફોલિયો',
    nav_orders: 'ઓર્ડર',
    nav_more: 'વધુ',
    nav_home: 'હોમ'
  }
};

const LanguageContext = createContext({
  lang: 'en',
  setLang: () => {},
  t: (key) => TRANSLATIONS.en[key] || key
});

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return TRANSLATIONS[saved] ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const setLang = (next) => {
    const safe = TRANSLATIONS[next] ? next : 'en';
    setLangState(safe);
    try {
      localStorage.setItem(LANG_KEY, safe);
    } catch {
      // ignore
    }
  };

  const t = (key) => TRANSLATIONS[lang]?.[key] || TRANSLATIONS.en[key] || key;

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
