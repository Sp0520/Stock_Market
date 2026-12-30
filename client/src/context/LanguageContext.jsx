import { createContext, useContext, useState } from 'react';

const LANG_KEY = 'finnexa_lang';

export const TRANSLATIONS = {
  en: {
    quickJump: 'Quick Jump / Search',
    light: 'LIGHT',
    dark: 'DARK',
    liveSse: 'Simulated / Delayed',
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
    nav_home: 'Home',
    buy: 'Buy',
    sell: 'Sell',
    watchlist: 'Watchlist',
    notifications: 'Notifications',
    forgotPassword: 'Forgot password?',
    resetPaper: 'Reset Paper Portfolio',
    holdings: 'Holdings',
    availableCash: 'Available Cash',
    totalNetWorth: 'Total Net Worth',
    exportCsv: 'Export CSV',
    contractNote: 'Contract Note',
    redeem: 'Redeem',
    withdraw: 'Withdraw',
    orderBook: 'Order Book & Market Depth',
    quantity: 'Quantity (Shares)',
    executeOrder: 'Execute Order',
    invested: 'Invested',
    currentValue: 'Current Value',
    overallPnl: 'Overall Profit / Loss',
    todaysPnl: "Today's P&L",
    topGainers: 'Top Gainers',
    topLosers: 'Top Losers',
    ipoWatch: 'IPO Watch',
    compareFunds: 'Compare Side-by-Side',
    signIn: 'Sign In',
    openAccount: 'Open Account'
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
    nav_home: 'होम',
    buy: 'खरीदें',
    sell: 'बेचें',
    watchlist: 'वॉचलिस्ट',
    notifications: 'सूचनाएँ',
    forgotPassword: 'पासवर्ड भूल गए?',
    resetPaper: 'पेपर पोर्टफोलियो रीसेट करें',
    holdings: 'होल्डिंग्स',
    availableCash: 'उपलब्ध नकद',
    totalNetWorth: 'कुल संपत्ति',
    exportCsv: 'CSV निर्यात करें',
    contractNote: 'कॉन्ट्रैक्ट नोट',
    redeem: 'रिडीम करें',
    withdraw: 'निकालें',
    orderBook: 'ऑर्डर बुक और मार्केट डेप्थ',
    quantity: 'मात्रा (शेयर)',
    executeOrder: 'ऑर्डर लगाएँ',
    invested: 'निवेशित राशि',
    currentValue: 'वर्तमान मूल्य',
    overallPnl: 'कुल लाभ / हानि',
    todaysPnl: 'आज का लाभ / हानि',
    topGainers: 'शीर्ष बढ़त वाले',
    topLosers: 'शीर्ष गिरावट वाले',
    ipoWatch: 'आईपीओ वॉच',
    compareFunds: 'तुलना करें',
    signIn: 'साइन इन',
    openAccount: 'खाता खोलें'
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
    nav_home: 'હોમ',
    buy: 'ખરીદો',
    sell: 'વેચો',
    watchlist: 'વોચલિસ્ટ',
    notifications: 'સૂચનાઓ',
    forgotPassword: 'પાસવર્ડ ભૂલી ગયા?',
    resetPaper: 'પેપર પોર્ટફોલિયો રીસેટ કરો',
    holdings: 'હોલ્ડિંગ્સ',
    availableCash: 'ઉપલબ્ધ રોકડ',
    totalNetWorth: 'કુલ સંપત્તિ',
    exportCsv: 'CSV નિકાસ કરો',
    contractNote: 'કોન્ટ્રાક્ટ નોટ',
    redeem: 'રિડીમ કરો',
    withdraw: 'ઉપાડો',
    orderBook: 'ઓર્ડર બુક અને માર્કેટ ડેપ્થ',
    quantity: 'જથ્થો (શેર)',
    executeOrder: 'ઓર્ડર મૂકો',
    invested: 'રોકાણ કરેલ',
    currentValue: 'હાલનું મૂલ્ય',
    overallPnl: 'કુલ નફો / નુકસાન',
    todaysPnl: 'આજનો નફો / નુકસાન',
    topGainers: 'ટોચના વધતા શેર',
    topLosers: 'ટોચના ઘટતા શેર',
    ipoWatch: 'આઈપીઓ વોચ',
    compareFunds: 'તુલના કરો',
    signIn: 'સાઇન ઇન',
    openAccount: 'ખાતું ખોલો'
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
