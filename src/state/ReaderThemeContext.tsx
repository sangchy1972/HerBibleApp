import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  isReaderThemeId, readerThemePalette, type ReaderThemeId, type ReaderThemePalette,
} from '../constants/readerThemes';

// Shared reading-theme preference synced with `bible:reader-settings:v1`.
// Updating the theme in SettingsScreen OR inside BibleScreen's Aa sheet writes
// the same key (merging into the existing JSON so typography settings are
// preserved) and updates every long-form reading screen immediately.
export const READER_SETTINGS_KEY = 'bible:reader-settings:v1';

interface ReaderThemeContextValue {
  themeId: ReaderThemeId;
  palette: ReaderThemePalette;
  setThemeId: (id: ReaderThemeId) => void;
}

const ReaderThemeContext = createContext<ReaderThemeContextValue>({
  themeId: 'default',
  palette: readerThemePalette('default'),
  setThemeId: () => {},
});

export function ReaderThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ReaderThemeId>('default');

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(READER_SETTINGS_KEY).then(raw => {
      if (!alive || !raw) return;
      try {
        const parsed = JSON.parse(raw) as { theme?: unknown };
        if (isReaderThemeId(parsed?.theme)) setThemeIdState(parsed.theme);
      } catch { /* keep default */ }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const setThemeId = useCallback((next: ReaderThemeId) => {
    setThemeIdState(next);
    AsyncStorage.getItem(READER_SETTINGS_KEY)
      .then(raw => {
        let base: Record<string, unknown> = {};
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed;
          } catch { /* start fresh */ }
        }
        return AsyncStorage.setItem(READER_SETTINGS_KEY, JSON.stringify({ ...base, theme: next }));
      })
      .catch(() => {});
  }, []);

  const value = useMemo<ReaderThemeContextValue>(() => ({
    themeId,
    palette: readerThemePalette(themeId),
    setThemeId,
  }), [themeId, setThemeId]);

  return <ReaderThemeContext.Provider value={value}>{children}</ReaderThemeContext.Provider>;
}

export function useReaderTheme(): ReaderThemeContextValue {
  return useContext(ReaderThemeContext);
}
