import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MIN_FONT_SIZE } from '../constants/theme';
import { logEvent } from '../services/firebase';

// Global Comfort / Giant Text mode (PRD-1: 45+ women audience accessibility).
//
// Two clean tiers so layouts never break on iPhone SE while noticeably easing
// eye strain across Prayer, Plans, Affirmations, Night Sanctuary, and Reader:
//   • 'standard' → 1.00×
//   • 'comfort'  → 1.18× (capped cleanly per call-site with `comfortFont(size)`)

export type DisplayScaleMode = 'standard' | 'comfort';

export const DISPLAY_SCALE_MULTIPLIER: Record<DisplayScaleMode, number> = {
  standard: 1.0,
  comfort: 1.18,
};

const STORAGE_KEY = 'display:scaleMode:v1';

export function scaleComfortFont(base: number, mode: DisplayScaleMode, maxCap?: number): number {
  const scaled = Math.round(base * DISPLAY_SCALE_MULTIPLIER[mode] * 10) / 10;
  const bounded = maxCap != null ? Math.min(scaled, maxCap) : scaled;
  return Math.max(MIN_FONT_SIZE, bounded);
}

interface DisplayScaleState {
  mode: DisplayScaleMode;
  isComfort: boolean;
  multiplier: number;
  setMode: (mode: DisplayScaleMode) => void;
  /** Scale a typography size according to current Comfort Text preference. */
  fs: (base: number, maxCap?: number) => number;
}

const Ctx = createContext<DisplayScaleState | null>(null);

export function DisplayScaleProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<DisplayScaleMode>('standard');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'comfort' || v === 'standard') setModeState(v);
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback((next: DisplayScaleMode) => {
    setModeState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
    logEvent('display_scale_changed', { mode: next });
  }, []);

  const value = useMemo<DisplayScaleState>(() => ({
    mode,
    isComfort: mode === 'comfort',
    multiplier: DISPLAY_SCALE_MULTIPLIER[mode],
    setMode,
    fs: (base, maxCap) => scaleComfortFont(base, mode, maxCap),
  }), [mode, setMode]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const DEFAULT_VALUE: DisplayScaleState = {
  mode: 'standard',
  isComfort: false,
  multiplier: 1.0,
  setMode: () => {},
  fs: (base) => base,
};

export function useDisplayScale(): DisplayScaleState {
  return useContext(Ctx) ?? DEFAULT_VALUE;
}
