import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Cadence for the "set your prayer reminders" nudge. The HOST gates on
// "notifications still OFF + onboarding done"; this context only owns the
// timing. First prompt ~20h after we first became eligible (so it never lands in
// the same session the user just declined during onboarding), then ONCE A DAY
// for as long as notifications stay off (owner 2026-08-08 — it used to escalate
// 3,4,5,6,7 days, which the owner judged far too slow). It does NOT stop once
// she has picked her times — see setReminderShouldShow for why.
//
// The permission side is genuinely live, not cached: NotificationsContext
// re-reads getPermissionsAsync() on every foreground, so a user who grants and
// later REVOKES in system settings comes back into scope automatically.

const STORAGE_KEY = 'setReminderNudge:v1';
const FIRST_DELAY_MS = 20 * 3_600_000;   // ~20h after the baseline

const ymdOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface SetReminderPersisted {
  baselineAt: number;   // ms when first eligible (0 = not tracking yet)
  lastShownAt: number;
  promptCount: number;
  configured: boolean;
}
const DEFAULT: SetReminderPersisted = { baselineAt: 0, lastShownAt: 0, promptCount: 0, configured: false };

// Pure decision — exported for tests.
//
// `configured` deliberately does NOT stop this any more (owner 2026-08-09). It
// means one thing only: she has chosen her times, so never ask her to choose
// them again — that was the "why is it asking me twice" complaint. It says
// nothing about the OS permission, and the host is gated on `!permissionGranted`,
// so while notifications are off this keeps coming back daily and asks for the
// PERMISSION instead. Two different questions; only the first one is answered.
export function setReminderShouldShow(s: SetReminderPersisted, now = Date.now()): boolean {
  if (s.baselineAt === 0) return false;
  if (s.promptCount === 0) return now - s.baselineAt >= FIRST_DELAY_MS;
  // Daily, and at most once a day — compared on the LOCAL CALENDAR DAY, not on
  // a rolling 24h window: a 24h gap drifts later every day (10:00 → 10:05 → …)
  // until it lands outside her usual session and the ask silently stops.
  return ymdOf(new Date(s.lastShownAt)) !== ymdOf(new Date(now));
}

interface State {
  ready: boolean;
  shouldShow: () => boolean;
  /** Has she already chosen her times? Gates the TIME half of the ask only —
   *  the permission half keeps coming back while notifications are off. */
  configured: boolean;
  /** Anchor the cadence baseline the first time the nudge becomes eligible. */
  noteEligible: () => void;
  markShown: () => void;
  markConfigured: () => void;
}

const Ctx = createContext<State | null>(null);

export function SetReminderTimeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SetReminderPersisted>(DEFAULT);
  const stateRef = useRef<SetReminderPersisted>(DEFAULT);
  stateRef.current = state;
  const [ready, setReady] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const load = async (attempt: number): Promise<void> => {
      let raw: string | null;
      try { raw = await AsyncStorage.getItem(STORAGE_KEY); } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (raw) {
        try {
          const disk = { ...DEFAULT, ...JSON.parse(raw) } as SetReminderPersisted;
          setState(prev => {
            const merged: SetReminderPersisted = {
              baselineAt: disk.baselineAt || prev.baselineAt,
              lastShownAt: Math.max(disk.lastShownAt, prev.lastShownAt),
              promptCount: Math.max(disk.promptCount, prev.promptCount),
              configured: !!(disk.configured || prev.configured),
            };
            stateRef.current = merged;
            return merged;
          });
        } catch {}
      }
      setReady(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!ready || !dirtyRef.current) return;
    dirtyRef.current = false;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
  }, [ready, state]);

  const update = (fn: (prev: SetReminderPersisted) => SetReminderPersisted | null) => {
    setState(prev => {
      const next = fn(prev);
      if (!next) return prev;
      stateRef.current = next;
      dirtyRef.current = true;
      return next;
    });
  };

  const value = useMemo<State>(() => ({
    ready,
    shouldShow: () => setReminderShouldShow(stateRef.current),
    noteEligible: () => update(prev => (prev.baselineAt === 0 ? { ...prev, baselineAt: Date.now() } : null)),
    markShown: () => update(prev => ({ ...prev, lastShownAt: Date.now(), promptCount: prev.promptCount + 1 })),
    configured: state.configured,
    markConfigured: () => update(prev => (prev.configured ? null : { ...prev, configured: true })),
  }), [state, ready]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSetReminderTime(): State {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useSetReminderTime must be used inside SetReminderTimeProvider');
  return ctx;
}
