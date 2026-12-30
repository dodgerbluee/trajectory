import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNotify } from '@shared/hooks';
import type { UserPreferences } from '@shared/types/api';
import { parseAccent, type Accent } from '@lib/accents';
import { accountApi } from '@lib/api';
import { setDateFormat as formatDatesAs, type DateFormat } from '@lib/date-utils';
import { useAuth } from './AuthContext';

export type ThemePreference = 'light' | 'dark' | 'system';

interface PreferencesContextType {
  theme: ThemePreference;
  accent: Accent;
  dateFormat: DateFormat;
  setTheme: (theme: ThemePreference) => void;
  setAccent: (accent: Accent) => void;
  setDateFormat: (format: DateFormat) => void;
}

const STORAGE_THEME = 'theme';
const STORAGE_ACCENT = 'accent';
const STORAGE_DATE_FORMAT = 'dateFormat';

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

function parseTheme(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function parseDateFormat(value: string | null): DateFormat {
  return value === 'DD/MM/YYYY' || value === 'YYYY-MM-DD' ? value : 'MM/DD/YYYY';
}

/** Kept on the device so they apply before the server answers, and on the account for other devices. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const [notify, notice] = useNotify();
  const [theme, setThemeState] = useState(() => parseTheme(localStorage.getItem(STORAGE_THEME)));
  const [accent, setAccentState] = useState(() => parseAccent(localStorage.getItem(STORAGE_ACCENT)));
  const [dateFormat, setDateFormatState] = useState(() => {
    const format = parseDateFormat(localStorage.getItem(STORAGE_DATE_FORMAT));
    formatDatesAs(format);
    return format;
  });

  const applyTheme = useCallback((value: ThemePreference) => {
    localStorage.setItem(STORAGE_THEME, value);
    setThemeState(value);
  }, []);
  const applyAccent = useCallback((value: Accent) => {
    localStorage.setItem(STORAGE_ACCENT, value);
    setAccentState(value);
  }, []);
  const applyDateFormat = useCallback((value: DateFormat) => {
    localStorage.setItem(STORAGE_DATE_FORMAT, value);
    // Before rendering again, because formatting functions read it from there
    formatDatesAs(value);
    setDateFormatState(value);
  }, []);

  useEffect(() => {
    if (userId === undefined) return;
    let current = true;
    accountApi
      .getPreferences()
      .then(({ data }) => {
        if (!current) return;
        applyTheme(parseTheme(data.theme));
        applyDateFormat(parseDateFormat(data.date_format));
        const picked = localStorage.getItem(STORAGE_ACCENT);
        if (data.accent) applyAccent(parseAccent(data.accent));
        // Picked before the account could remember it
        else if (picked) return accountApi.updatePreferences({ accent: parseAccent(picked) });
      })
      .catch(() => {
        // The ones on this device still apply
      });
    return () => {
      current = false;
    };
  }, [userId, applyTheme, applyAccent, applyDateFormat]);

  const save = useCallback(
    (changes: Partial<UserPreferences>) => {
      if (userId === undefined) return;
      accountApi
        .updatePreferences(changes)
        .catch(() => notify('Could not save that to your account. It only changed on this device.', 'error'));
    },
    [userId, notify]
  );

  const value = useMemo<PreferencesContextType>(
    () => ({
      theme,
      accent,
      dateFormat,
      setTheme: (next) => {
        applyTheme(next);
        save({ theme: next });
      },
      setAccent: (next) => {
        applyAccent(next);
        save({ accent: next });
      },
      setDateFormat: (next) => {
        applyDateFormat(next);
        save({ date_format: next });
      },
    }),
    [theme, accent, dateFormat, applyTheme, applyAccent, applyDateFormat, save]
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
      {notice}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (context === undefined) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return context;
}
