import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface ActivityState {
  hydrated: boolean;
  dates: Set<string>;        // 'YYYY-MM-DD'
  streak: number;            // consecutive days ending today (or yesterday if today not yet marked)
  markToday: () => void;
  markDate: (date: string) => void;
}

const ActivityContext = createContext<ActivityState | null>(null);
const STORAGE_KEY = 'activity:dates';

const dateKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const todayString = () => dateKey(new Date());

const computeStreak = (dates: Set<string>): number => {
  if (dates.size === 0) return 0;
  const cur = new Date();
  // Allow grace: if today not yet marked, start counting from yesterday so the streak doesn't "break" until a full day is missed.
  if (!dates.has(dateKey(cur))) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  while (dates.has(dateKey(cur))) {
    streak++;
    cur.setDate(cur.getDate() - 1);
  }
  return streak;
};

export function ActivityProvider({ children }: { children: React.ReactNode }) {
  const [dates, setDates] = useState<Set<string>>(new Set());
  // A write must not land before the read that should precede it. The home
  // screen's mount calls markToday() at once, and on a slow cold start the read
  // was still queued: [today] was persisted over the whole history, the read
  // then replaced it in memory (today gone again), and on a second open that
  // day — today already stored, so markToday a no-op — nothing ever wrote the
  // history back. The streak was gone at the next launch (review 2026-09-24).
  // Until the read resolves a mark only updates state; the effect below writes
  // the union once.
  const hydrated = useRef(false);
  const [hydratedState, setHydratedState] = useState(false);
  const dirty = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (!raw) return;
        let stored: unknown;
        try { stored = JSON.parse(raw); } catch { return; }
        if (!Array.isArray(stored)) return;
        const parsed = stored as string[];
        // Union, not replace: whatever was marked before the read landed stays.
        setDates(prev => (prev.size ? new Set([...parsed, ...prev]) : new Set(parsed)));
      })
      .catch(() => {})
      .finally(() => { hydrated.current = true; setHydratedState(true); });
  }, []);

  const persist = (next: Set<string>) => {
    setDates(next);
    if (!hydrated.current) { dirty.current = true; return; }
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...next])).catch(() => {});
  };

  // A mark that beat the read is written once, against the merged set.
  useEffect(() => {
    if (!hydratedState || !dirty.current) return;
    dirty.current = false;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify([...dates])).catch(() => {});
  }, [hydratedState, dates]);

  const value = useMemo<ActivityState>(() => ({
    hydrated: hydratedState,
    dates,
    streak: computeStreak(dates),
    markToday: () => {
      const d = todayString();
      if (dates.has(d)) return;
      const next = new Set(dates);
      next.add(d);
      persist(next);
    },
    markDate: (d) => {
      if (dates.has(d)) return;
      const next = new Set(dates);
      next.add(d);
      persist(next);
    },
  }), [hydratedState, dates]);

  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity() {
  const ctx = useContext(ActivityContext);
  if (!ctx) throw new Error('useActivity must be used inside ActivityProvider');
  return ctx;
}
