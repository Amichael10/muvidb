import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext();

const VALID_THEMES = new Set(['dark', 'light', 'christmas']);

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    // This initialiser runs during server rendering too, where there is no
    // localStorage — read it only in the browser. The server always renders
    // 'dark', and the effect below re-applies the saved theme after hydration.
    // No hydration mismatch: the theme is applied as a class on <html> by that
    // effect, not baked into React-rendered markup.
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem('theme');
    if (saved && VALID_THEMES.has(saved)) return saved;
    return 'dark'; // Default to dark mode
  });

  const [baseTheme, setBaseTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    const savedBase = localStorage.getItem('theme_base');
    if (savedBase === 'light' || savedBase === 'dark') return savedBase;
    const saved = localStorage.getItem('theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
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
