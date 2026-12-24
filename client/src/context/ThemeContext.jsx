import { createContext, useContext, useEffect, useState } from 'react';

const THEME_KEY = 'finnexa_theme';
const BROKER_UI_KEY = 'finnexa_broker_ui';
const VALID_BROKERS = new Set(['finnexa', 'groww', 'upstox', 'angelone']);

const ThemeContext = createContext({
  theme: 'dark',
  toggleTheme: () => {},
  brokerTheme: 'finnexa',
  setBrokerTheme: () => {}
});

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [brokerTheme, setBrokerThemeState] = useState(() => {
    try {
      const saved = localStorage.getItem(BROKER_UI_KEY);
      return VALID_BROKERS.has(saved) ? saved : 'finnexa';
    } catch {
      return 'finnexa';
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-broker', brokerTheme);
    }
    try {
      localStorage.setItem(BROKER_UI_KEY, brokerTheme);
    } catch {
      // ignore
    }
  }, [brokerTheme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const setBrokerTheme = (next) => {
    if (VALID_BROKERS.has(next)) setBrokerThemeState(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, brokerTheme, setBrokerTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
