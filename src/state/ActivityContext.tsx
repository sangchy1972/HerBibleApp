import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';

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

const computeStreak = (dates: Set<string>, anchorYmd?: string): number => {
  if (dates.size === 0) return 0;
  let cur: Date;
  if (anchorYmd && /^\d{4}-\d{2}-\d{2}$/.test(anchorYmd)) {
    const [y, m, d] = anchorYmd.split('-').map(Number);
    cur = new Date(y, m - 1, d, 12);
  } else {
    cur = new Date();
  }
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
  const todayYmd = useCurrentDayYmd();
  const [hydratedState, setHydratedState] = useState(false);
  const dirty = useRef(false);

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
          const stored = JSON.parse(raw);
          if (Array.isArray(stored)) {
            const parsed = stored as string[];
            // Union, not replace: whatever was marked before the read landed stays.
            setDates(prev => (prev.size ? new Set([...parsed, ...prev]) : new Set(parsed)));
          }
        } catch {}
      }
      setHydratedState(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  // Persist after commit once hydrated so pre-hydration marks and rapid calls
  // always write the merged latest set.
  useEffect(() => {
    if (!hydratedState || !dirty.current) return;
    dirty.current = false;
    setItemCritical(STORAGE_KEY, JSON.stringify([...dates])).catch(() => {});
  }, [hydratedState, dates]);

  const addDate = (d: string) => {
    setDates(prev => {
      if (prev.has(d)) return prev;
      const next = new Set(prev);
      next.add(d);
      dirty.current = true;
      return next;
    });
  };

  const value = useMemo<ActivityState>(() => ({
    hydrated: hydratedState,
    dates,
    streak: computeStreak(dates, todayYmd),
    markToday: () => addDate(todayString()),
    markDate: (d) => addDate(d),
  }), [hydratedState, dates, todayYmd]);

  return <ActivityContext.Provider value={value}>{children}</ActivityContext.Provider>;
}

export function useActivity() {
  const ctx = useContext(ActivityContext);
  if (!ctx) throw new Error('useActivity must be used inside ActivityProvider');
  return ctx;
}
