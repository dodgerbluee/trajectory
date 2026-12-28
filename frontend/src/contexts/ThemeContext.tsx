import { createContext, useContext, useEffect, useLayoutEffect, useState, ReactNode } from 'react';
import { Theme as RadixTheme } from '@radix-ui/themes';
import { usePreferences } from './PreferencesContext';

export type Theme = 'light' | 'dark' | 'system';

interface ThemeContextType {
  theme: Theme;
  effectiveTheme: 'light' | 'dark';
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme, accent, setTheme } = usePreferences();

  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>(() => {
    if (theme === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return theme;
  });

  useEffect(() => {
    const root = document.documentElement;

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const updateTheme = (e: MediaQueryListEvent | MediaQueryList) => {
        const newTheme = e.matches ? 'dark' : 'light';
        setEffectiveTheme(newTheme);
        root.setAttribute('data-theme', newTheme);
      };

      updateTheme(mediaQuery);
      mediaQuery.addEventListener('change', updateTheme);

      return () => mediaQuery.removeEventListener('change', updateTheme);
    } else {
      setEffectiveTheme(theme);
      root.setAttribute('data-theme', theme);
    }
  }, [theme]);

  // The root element carries the Radix attributes too, so our own tokens can use
  // its color scales, and dialogs portalled to <body> are themed like the rest.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', effectiveTheme);
    root.classList.add('radix-themes');
    root.classList.toggle('dark', effectiveTheme === 'dark');
    root.classList.toggle('light', effectiveTheme === 'light');
    root.setAttribute('data-accent-color', accent);
    root.setAttribute('data-gray-color', 'slate');
    root.setAttribute('data-radius', 'large');
    root.setAttribute('data-scaling', '110%');
  }, [effectiveTheme, accent]);

  const toggleTheme = () => {
    const newTheme = effectiveTheme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
  };

  return (
    <ThemeContext.Provider value={{ theme, effectiveTheme, setTheme, toggleTheme }}>
      <RadixTheme
        appearance={effectiveTheme}
        accentColor={accent}
        grayColor="slate"
        radius="large"
        scaling="110%"
        panelBackground="solid"
        hasBackground={false}
      >
        {children}
      </RadixTheme>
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
