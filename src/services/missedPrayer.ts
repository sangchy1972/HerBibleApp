import type { DayRecord, PrayerKind } from '../state/PrayerContext';

// The missed-prayer prompt (owner 2026-09-24): after she opens the app, if one
// of the last three days has EXACTLY one of its two prayers done, put a card
// in front of her that walks her to the missing one. A day with neither is not
// offered — two make-ups in one sitting is not something one prompt can carry
// — and a day with both needs nothing. The most recent such day wins. Every
// rule here is pure so the host stays a thin shell (tests: missedPrayer.test).

export const MAKEUP_LOOKBACK_DAYS = 3;
export const MISSED_PRAYER_KEY = 'nudge:missedPrayer:v1';

export interface MakeupTarget { ymd: string; kind: PrayerKind; daysAgo: number }

export interface MissedPrayerPersisted {
  /** Local YMD the card last showed — at most one showing per day. */
  lastShownYmd: string;
  /** `${ymd}:${kind}` → when she confirmed "leave it"; never asked again. */
  skipped: Record<string, number>;
}
export const EMPTY_MISSED_PRAYER: MissedPrayerPersisted = { lastShownYmd: '', skipped: {} };

const pad = (n: number) => String(n).padStart(2, '0');
/** Local YMD minus `n` days (UTC-based arithmetic on the parts → DST-immune). */
export function ymdMinusDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) - n * 86_400_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const skipKey = (t: Pick<MakeupTarget, 'ymd' | 'kind'>) => `${t.ymd}:${t.kind}`;

export function findMakeupTarget(
  recordOn: (ymd: string) => DayRecord | undefined,
  todayYmd: string,
  skipped: Record<string, number>,
  lookback = MAKEUP_LOOKBACK_DAYS,
): MakeupTarget | null {
  for (let d = 1; d <= lookback; d++) {
    const ymd = ymdMinusDays(todayYmd, d);
    const r = recordOn(ymd);
    if (!r || r.m === r.e) continue;              // none, or both — nothing one card can complete
    const kind: PrayerKind = r.m ? 'evening' : 'morning';
    if (skipped[skipKey({ ymd, kind })]) continue;
    return { ymd, kind, daysAgo: d };
  }
  return null;
}

export function sanitizeMissedPrayer(raw: unknown): MissedPrayerPersisted {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<MissedPrayerPersisted>;
  const skipped: Record<string, number> = {};
  if (p.skipped && typeof p.skipped === 'object') {
    for (const [k, v] of Object.entries(p.skipped)) if (typeof v === 'number') skipped[k] = v;
  }
  return { lastShownYmd: typeof p.lastShownYmd === 'string' ? p.lastShownYmd : '', skipped };
}
