import { createContext, useContext, useEffect, useRef, useState } from 'react';

const ThemeContext = createContext();

const VALID_THEMES = new Set(['dark', 'light']);

export function ThemeProvider({ children }) {
  // Always start with the same state on SSR and the first client hydration pass
  // so theme-driven markup (like theme icons) matches server HTML.
  const [theme, setTheme] = useState('dark');
  const hydratedRef = useRef(false);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const savedBase = localStorage.getItem('theme_base');
    // Migrate returning users off the retired Christmas theme onto their previous base theme.
    const nextTheme = saved && VALID_THEMES.has(saved)
      ? saved
      : (savedBase === 'light' || savedBase === 'dark' ? savedBase : 'dark');
    hydratedRef.current = true;
    setTheme(nextTheme);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark', 'christmas');
    root.classList.add(theme);
    localStorage.setItem('theme', theme);
    localStorage.setItem('theme_base', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
