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
  /** Words of Jesus in Red (free reader toggle, synced across Aa sheet & Settings). */
  redLetter: boolean;
  setRedLetter: (enabled: boolean) => void;
}

const ReaderThemeContext = createContext<ReaderThemeContextValue>({
  themeId: 'default',
  palette: readerThemePalette('default'),
  setThemeId: () => {},
  redLetter: true,
  setRedLetter: () => {},
});

let writeQueue: Promise<void> = Promise.resolve();

function mergeReaderSetting(patch: Record<string, unknown>): void {
  writeQueue = writeQueue
    .then(() => AsyncStorage.getItem(READER_SETTINGS_KEY))
    .then(raw => {
      let base: Record<string, unknown> = {};
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) base = parsed;
        } catch { /* start fresh */ }
      }
      return AsyncStorage.setItem(READER_SETTINGS_KEY, JSON.stringify({ ...base, ...patch }));
    })
    .catch(() => {});
}

export function ReaderThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<ReaderThemeId>('default');
  const [redLetter, setRedLetterState] = useState<boolean>(true);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(READER_SETTINGS_KEY).then(raw => {
      if (!alive || !raw) return;
      try {
        const parsed = JSON.parse(raw) as { theme?: unknown; redLetter?: unknown };
        if (isReaderThemeId(parsed?.theme)) setThemeIdState(parsed.theme);
        if (typeof parsed?.redLetter === 'boolean') setRedLetterState(parsed.redLetter);
      } catch { /* keep defaults */ }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const setThemeId = useCallback((next: ReaderThemeId) => {
    setThemeIdState(next);
    mergeReaderSetting({ theme: next });
  }, []);

  const setRedLetter = useCallback((next: boolean) => {
    setRedLetterState(next);
    mergeReaderSetting({ redLetter: next });
  }, []);

  const value = useMemo<ReaderThemeContextValue>(() => ({
    themeId,
    palette: readerThemePalette(themeId),
    setThemeId,
    redLetter,
    setRedLetter,
  }), [themeId, setThemeId, redLetter, setRedLetter]);

  return <ReaderThemeContext.Provider value={value}>{children}</ReaderThemeContext.Provider>;
}

export function useReaderTheme(): ReaderThemeContextValue {
  return useContext(ReaderThemeContext);
}
