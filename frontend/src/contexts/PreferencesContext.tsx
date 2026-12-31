import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNotify } from '@shared/hooks';
import type { UserPreferences } from '@shared/types/api';
import { parseAccent, type Accent } from '@lib/accents';
import { accountApi } from '@lib/api';
import { setDateFormat as formatDatesAs, type DateFormat } from '@lib/date-utils';
import { regionalUnits, setUnits as measureIn, type Units } from '@lib/units';
import { useAuth } from './AuthContext';

export type ThemePreference = 'light' | 'dark' | 'system';

interface PreferencesContextType {
  theme: ThemePreference;
  accent: Accent;
  dateFormat: DateFormat;
  units: Units;
  /** Show the contributor badge. */
  contributor: boolean;
  setTheme: (theme: ThemePreference) => void;
  setAccent: (accent: Accent) => void;
  setDateFormat: (format: DateFormat) => void;
  setUnits: (units: Units) => void;
  /** Turns the badge on. Throws if the code is not right. */
  addContributorBadge: (code: string) => Promise<void>;
  removeContributorBadge: () => Promise<void>;
}

const STORAGE_THEME = 'theme';
const STORAGE_ACCENT = 'accent';
const STORAGE_DATE_FORMAT = 'dateFormat';
const STORAGE_UNITS = 'units';

const PreferencesContext = createContext<PreferencesContextType | undefined>(undefined);

function parseTheme(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

function parseDateFormat(value: string | null): DateFormat {
  return value === 'DD/MM/YYYY' || value === 'YYYY-MM-DD' ? value : 'MM/DD/YYYY';
}

function parseUnits(value: string | null): Units {
  return value === 'us' || value === 'metric' ? value : regionalUnits();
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

  const [units, setUnitsState] = useState(() => {
    const stored = parseUnits(localStorage.getItem(STORAGE_UNITS));
    measureIn(stored);
    return stored;
  });

  // Not kept on the device, where the next person to sign in would start with it
  const [contributor, setContributor] = useState(false);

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

  const applyUnits = useCallback((value: Units) => {
    localStorage.setItem(STORAGE_UNITS, value);
    measureIn(value);
    setUnitsState(value);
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
        applyUnits(parseUnits(data.units));
        setContributor(data.contributor === true);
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
      setContributor(false);
    };
  }, [userId, applyTheme, applyAccent, applyDateFormat, applyUnits]);

  const save = useCallback(
    (changes: Partial<Omit<UserPreferences, 'contributor'>>) => {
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
      units,
      contributor,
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
      setUnits: (next) => {
        applyUnits(next);
        save({ units: next });
      },
      addContributorBadge: async (code) => {
        await accountApi.addContributorBadge(code);
        setContributor(true);
      },
      removeContributorBadge: async () => {
        await accountApi.removeContributorBadge();
        setContributor(false);
      },
    }),
    [theme, accent, dateFormat, units, contributor, applyTheme, applyAccent, applyDateFormat, applyUnits, save]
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
