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
    loadingModule: 'Loading module...'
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
    loadingModule: 'मॉड्यूल लोड हो रहा है...'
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
    loadingModule: 'મોડ્યુલ લોડ થઈ રહ્યું છે...'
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
