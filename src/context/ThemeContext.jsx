import { createContext, useContext, useEffect, useRef, useState } from 'react';

const ThemeContext = createContext();

const VALID_THEMES = new Set(['dark', 'light', 'christmas']);

export function ThemeProvider({ children }) {
  // Always start with the same state on SSR and the first client hydration pass
  // so theme-driven markup (like Christmas visuals or theme icons) matches server HTML.
  const [theme, setTheme] = useState('dark');
  const [baseTheme, setBaseTheme] = useState('dark');
  const hydratedRef = useRef(false);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const savedBase = localStorage.getItem('theme_base');
    const nextTheme = saved && VALID_THEMES.has(saved) ? saved : 'dark';
    const nextBase = savedBase === 'light' || savedBase === 'dark'
      ? savedBase
      : (nextTheme === 'light' ? 'light' : 'dark');
    hydratedRef.current = true;
    setTheme(nextTheme);
    setBaseTheme(nextBase);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark', 'christmas');
    root.classList.add(theme);
    localStorage.setItem('theme', theme);
    if (theme === 'dark' || theme === 'light') {
      localStorage.setItem('theme_base', theme);
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      setBaseTheme(next);
      return next;
    });
  };

  const toggleChristmas = () => {
    setTheme((prev) => {
      if (prev === 'christmas') {
        return baseTheme === 'light' ? 'light' : 'dark';
      }
      if (prev === 'dark' || prev === 'light') {
        setBaseTheme(prev);
      }
      return 'christmas';
    });
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isChristmas: theme === 'christmas',
        setTheme,
        toggleTheme,
        toggleChristmas,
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
