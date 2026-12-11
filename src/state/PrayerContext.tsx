import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
// Progress writes go through the storage guard: a full Android disk drops the
// re-fetchable caches and retries instead of losing the write silently.
import { setItemCritical } from '../services/storageBudget';
import { todayYmd as todayYmdNow, useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import { setUserProps } from '../services/firebase';
import { markFirstAmenCompleted } from '../services/ads';
import { prayerKindAt } from './prayerClock';

export type PrayerKind = 'morning' | 'evening';

// `mAt` / `eAt` — ISO timestamps recorded the moment the user marks each
// prayer done. Optional because pre-existing AsyncStorage records (from
// before the schema bump) don't have them; consumers that need the
// timestamp (e.g. earlyBirdStreak) treat missing as "doesn't qualify".
export interface DayRecord { m: boolean; e: boolean; mAt?: string; eAt?: string }
export type DayRecords = Record<string, DayRecord>;

interface PrayerState {
  hydrated: boolean;
  morning: boolean;              // currently-selected tab
  mDone: boolean;                // today's morning completed
  eDone: boolean;                // today's evening completed
  totalComplete: number;         // total days where BOTH prayers were done
  currentStreak: number;         // consecutive complete days ending today (or yesterday with grace)
  maxStreak: number;             // longest run of consecutive complete days
  // Consecutive days ending today (with 1-day grace) where the EARLIEST
  // prayer of that day was completed before 21:00 local. Drives the
  // milestone.dawn7 achievement. Days with records but no timestamps
  // (legacy data) don't qualify and break the streak.
  earlyBirdStreak: number;
  firstCompleteDate: string | null;   // earliest 'YYYY-MM-DD' with both done
  firstPrayedDate: string | null;     // earliest 'YYYY-MM-DD' with ANY prayer (m OR e) — the "streak started" date per user
  everPrayed: boolean;                // any record has m or e set — used to detect first-prayer onboarding moment
  everMorning: boolean;               // any record has m set — a MORNING prayer has been completed at least once
  /** Every day's record, read-only — the Activity timeline's prayer source. */
  records: Readonly<DayRecords>;
  wasCompleteOn: (dateKey: string) => boolean;
  recordOn: (dateKey: string) => DayRecord;
  setMorning: (v: boolean) => void;
  /** Record a completed prayer. `ymd` (local YYYY-MM-DD) is the make-up path:
   *  a missed slot earlier in the current week, prayed from the home week
   *  strip (owner 2026-09-13). Omitted → today. Streak/totals recompute from
   *  the records, so a filled gap heals the streak by construction. */
  markDone: (kind: PrayerKind, ymd?: string) => void;
}

const PrayerContext = createContext<PrayerState | null>(null);
const STORAGE_KEY = 'prayer:records:v1';

// Longest consecutive run within a sorted ascending list of YYYY-MM-DD strings.
function longestStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  let max = 1;
  let cur = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1] + 'T00:00:00');
    const curr = new Date(dates[i] + 'T00:00:00');
    prev.setDate(prev.getDate() + 1);
    if (prev.getTime() === curr.getTime()) {
      cur++;
      if (cur > max) max = cur;
    } else {
      cur = 1;
    }
  }
  return max;
}

// Active streak ending today, with a one-day grace if today isn't yet complete
// (so the streak doesn't break until a full day is missed). Mirrors the same
// grace policy as ActivityContext.computeStreak.
function activeStreak(dateSet: Set<string>): number {
  if (dateSet.size === 0) return 0;
  const cur = new Date();
  const k = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (!dateSet.has(k(cur))) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  while (dateSet.has(k(cur))) {
    streak++;
    cur.setDate(cur.getDate() - 1);
  }
  return streak;
}

// Consecutive days ending today (1-day grace, mirroring `activeStreak`)
// where the EARLIEST prayer of that day was completed before 21:00 local.
// Drives milestone.dawn7 — the user's chosen threshold. Treats records
// missing both timestamps (legacy data, schema-bump backfill) as
// non-qualifying so they break the streak.
const EARLY_BIRD_HOUR = 21;             // 9 PM local cutoff
function earlyBirdStreakOf(records: DayRecords): number {
  const k = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const qualifies = (rec: DayRecord | undefined) => {
    if (!rec) return false;
    const stamps = [rec.mAt, rec.eAt].filter(Boolean) as string[];
    if (stamps.length === 0) return false;
    // Earliest completion of the day. Local-time comparison via Date — the
    // ISO string parses to a Date, getHours() returns local hour.
    const earliestHour = Math.min(...stamps.map(s => new Date(s).getHours()));
    return earliestHour < EARLY_BIRD_HOUR;
  };
  const cur = new Date();
  // Today doesn't count yet → start from yesterday with grace, same as activeStreak.
  if (!qualifies(records[k(cur)])) cur.setDate(cur.getDate() - 1);
  let streak = 0;
  while (qualifies(records[k(cur)])) {
    streak++;
    cur.setDate(cur.getDate() - 1);
  }
  return streak;
}

export function PrayerProvider({ children }: { children: React.ReactNode }) {
  // Initial tab follows the CALENDAR DAY, not the prayer-start window. The day
  // rolls at midnight, so from 00:00 the user is in the new day's MORNING
  // context (this matches the "Good Morning" greeting and the verse-of-the-day).
  // Evening only takes over at 18:00. Morning prayer is startable from 00:00
  // (owner 2026-09-13 — the old 06:00 gate left a dead zone where nothing on
  // the home card was actionable), so the morning tab is live all day.
  // Previously `hr >= 6 && hr < 18`, which wrongly showed Evening from 00:00–06:00.
  const [hydrated, setHydrated] = useState(false);
  const [morning, setMorning] = useState(prayerKindAt() === 'morning');   // EVENING_STARTS_HOUR, state/prayerClock
  const [records, setRecords] = useState<DayRecords>({});
  const dirtyRef = useRef(false);
  // Local calendar day; ticks at midnight (foreground resume + midnight timer)
  // so mDone/eDone/markDone all key off the SAME day even when the app is left
  // open across midnight (without this, the value memo froze on yesterday).
  const todayYmd = useCurrentDayYmd();

  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const minIso = (a?: string, b?: string) => (a && b ? (a <= b ? a : b) : (a ?? b));
    const load = async (attempt: number): Promise<void> => {
      let raw: string | null;
      try { raw = await AsyncStorage.getItem(STORAGE_KEY); } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const disk = parsed as DayRecords;
            // Restored cloud or prior-version prayer history proves this user
            // has already completed an Amen, so unlock ads silently on hydrate.
            if (Object.values(disk).some(r => !!(r && (r.m || r.e)))) {
              markFirstAmenCompleted();
            }
            setRecords(prev => {
              if (!Object.keys(prev).length) return disk;
              const merged: DayRecords = { ...disk };
              for (const [k, v] of Object.entries(prev)) {
                const d = merged[k];
                merged[k] = d
                  ? {
                      m: !!(d.m || v.m),
                      e: !!(d.e || v.e),
                      mAt: minIso(d.mAt, v.mAt),
                      eAt: minIso(d.eAt, v.eAt),
                    }
                  : v;
              }
              return merged;
            });
          }
        } catch {}
      }
      setHydrated(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!hydrated || !dirtyRef.current) return;
    dirtyRef.current = false;
    setItemCritical(STORAGE_KEY, JSON.stringify(records)).catch(() => {});
  }, [hydrated, records]);

  const value = useMemo<PrayerState>(() => {
    const today = todayYmd;
    const todayRec = records[today] || { m: false, e: false };

    const completeDates = Object.entries(records)
      .filter(([, r]) => r.m && r.e)
      .map(([d]) => d)
      .sort();

    // Earliest day the user prayed AT ALL (morning OR evening). Per user, the
    // "streak started" date is their very first prayer — they don't have to
    // complete both halves of a day for the journey to have begun.
    const prayedDates = Object.entries(records)
      .filter(([, r]) => r.m || r.e)
      .map(([d]) => d)
      .sort();

    return {
      hydrated,
      morning,
      mDone: todayRec.m,
      eDone: todayRec.e,
      totalComplete: completeDates.length,
      currentStreak: activeStreak(new Set(completeDates)),
      maxStreak: longestStreak(completeDates),
      earlyBirdStreak: earlyBirdStreakOf(records),
      firstCompleteDate: completeDates[0] ?? null,
      firstPrayedDate: prayedDates[0] ?? null,
      everPrayed: prayedDates.length > 0,
      everMorning: Object.values(records).some(r => !!r?.m),
      records,
      wasCompleteOn: (dateKey) => {
        const r = records[dateKey];
        return !!(r && r.m && r.e);
      },
      recordOn: (dateKey) => records[dateKey] || { m: false, e: false },
      setMorning,
      markDone: (kind, ymd) => {
        const key = ymd ?? todayYmdNow();
        const nowIso = new Date().toISOString();
        setRecords(prev => {
          const cur = prev[key] || { m: false, e: false };
          // Stamp the completion time so earlyBirdStreakOf can read it later.
          // Idempotent: if the boolean is already true we don't overwrite the
          // earlier timestamp (preserves the actual moment the prayer landed).
          const next: DayRecord = kind === 'morning'
            ? { ...cur, m: true, mAt: cur.m ? cur.mAt : nowIso }
            : { ...cur, e: true, eAt: cur.e ? cur.eAt : nowIso };
          if (next.m === cur.m && next.e === cur.e) return prev;
          dirtyRef.current = true;
          return { ...prev, [key]: next };
        });
      },
    };
  }, [hydrated, morning, records, todayYmd]);

  // Durable analytics dimensions — the headline retention-driver cohorts:
  // does the user do BOTH slots, and what streak bucket are they in.
  useEffect(() => {
    const s = value.currentStreak;
    const bucket = s >= 30 ? '30+' : s >= 7 ? '7-29' : s >= 3 ? '3-6' : s >= 1 ? '1-2' : '0';
    setUserProps({ does_both_slots: value.totalComplete > 0 ? 'yes' : 'no', prayer_streak_bucket: bucket });
  }, [value.totalComplete, value.currentStreak]);

  return <PrayerContext.Provider value={value}>{children}</PrayerContext.Provider>;
}

export function usePrayer() {
  const ctx = useContext(PrayerContext);
  if (!ctx) throw new Error('usePrayer must be used inside PrayerProvider');
  return ctx;
}
