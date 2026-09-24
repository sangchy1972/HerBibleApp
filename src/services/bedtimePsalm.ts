import type { PsalmRef } from '../constants/gospelsPsalmsPlan';
import { ymdMinusDays } from './missedPrayer';

// "A Psalm before sleep" (owner 2026-09-24): an evening card on the home
// screen that opens tonight's Psalm in the reader with the lights low —
// narration and a 15-minute sleep timer where the edition has audio. The
// window, the once-a-night rule and the back-off are pure (bedtimePsalm.test).

export const BEDTIME_KEY = 'nudge:bedtimePsalm:v1';
export const BEDTIME_START_HOUR = 21;   // 21:00 …
export const BEDTIME_END_HOUR = 1;      // … 00:59 — a night straddles midnight
export const BEDTIME_SLEEP_MIN = 15;
export const BEDTIME_MAX_DISMISS = 3;   // three "Not tonight" in a row …
export const BEDTIME_PAUSE_DAYS = 14;   // … rest the card for two weeks

export interface BedtimePersisted {
  /** Night key (see nightKey) the card last showed. */
  lastShownYmd: string;
  dismissStreak: number;
  /** Local YMD before which the card stays quiet ('' = not paused). */
  pausedUntilYmd: string;
}
export const EMPTY_BEDTIME: BedtimePersisted = { lastShownYmd: '', dismissStreak: 0, pausedUntilYmd: '' };

export function inBedtimeWindow(hour: number): boolean {
  return hour >= BEDTIME_START_HOUR || hour < BEDTIME_END_HOUR;
}

/** The night 00:30 belongs to is yesterday's — one showing per NIGHT. */
export function nightKey(todayYmd: string, hour: number): string {
  return hour < BEDTIME_END_HOUR ? ymdMinusDays(todayYmd, 1) : todayYmd;
}

export function bedtimeShouldShow(p: BedtimePersisted, todayYmd: string, hour: number): boolean {
  if (!inBedtimeWindow(hour)) return false;
  if (p.lastShownYmd === nightKey(todayYmd, hour)) return false;
  if (p.pausedUntilYmd && todayYmd < p.pausedUntilYmd) return false;
  return true;
}

export function afterBedtimeShown(p: BedtimePersisted, night: string): BedtimePersisted {
  return { ...p, lastShownYmd: night };
}
export function afterBedtimeDismiss(p: BedtimePersisted, todayYmd: string): BedtimePersisted {
  const streak = p.dismissStreak + 1;
  if (streak >= BEDTIME_MAX_DISMISS) return { ...p, dismissStreak: 0, pausedUntilYmd: ymdMinusDays(todayYmd, -BEDTIME_PAUSE_DAYS) };
  return { ...p, dismissStreak: streak };
}
export function afterBedtimeTake(p: BedtimePersisted): BedtimePersisted {
  return { ...p, dismissStreak: 0, pausedUntilYmd: '' };
}

// Once the evening slot has read all 89 psalms, a calm psalm by the day.
export const CALM_PSALMS: readonly number[] = [4, 23, 27, 46, 62, 91, 121, 127, 131, 139];
export function tonightsPsalm(view: { complete: boolean; today: { eveningPsalm: PsalmRef } }, dayNumber: number): PsalmRef {
  if (view.complete) return { chapter: CALM_PSALMS[((dayNumber % CALM_PSALMS.length) + CALM_PSALMS.length) % CALM_PSALMS.length] };
  return view.today.eveningPsalm;
}

export function sanitizeBedtime(raw: unknown): BedtimePersisted {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<BedtimePersisted>;
  return {
    lastShownYmd: typeof p.lastShownYmd === 'string' ? p.lastShownYmd : '',
    dismissStreak: typeof p.dismissStreak === 'number' && p.dismissStreak >= 0 ? Math.floor(p.dismissStreak) : 0,
    pausedUntilYmd: typeof p.pausedUntilYmd === 'string' ? p.pausedUntilYmd : '',
  };
}
