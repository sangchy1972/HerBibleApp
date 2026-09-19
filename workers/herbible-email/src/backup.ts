// Parse the cloud-backup document's `payload` (the app's AsyncStorage keys
// serialised as JSON strings — see src/services/progressMerge.ts MERGERS) into
// the few facts the emails need. Pure; every field is optional and every
// parse failure degrades to "unknown", never a throw: this runs against
// documents written by every app version that ever shipped.
import { normalizeLocale } from './copy';
import type { Locale } from './types';

export interface PlanProgress {
  slug: string;
  completedDays: number[];
  firstStartedAt: number | null;
  finishedAt: number | null;
  lastDayYmd: string | null;
}

export interface EarnedBadge { id: string; firstAwardedAt: number }

// Written by the app from 1.6.2 (`email:profile:v1`); absent on older builds.
export interface EmailProfileHints {
  email?: string;
  timezone?: string;
  country?: string;
  consent?: { marketing?: 'granted' | 'denied' | 'pending'; habit?: boolean; badge?: boolean; textVersion?: string; at?: number; source?: string };
}

export interface ReaderSnapshot {
  locale: Locale;
  hints: EmailProfileHints;
  signedUp: boolean;
  firstLaunchYmd: string | null;
  activityDates: string[];          // sorted ascending, unique, YYYY-MM-DD
  lastActiveYmd: string | null;
  plans: PlanProgress[];
  planStarted: boolean;
  badges: EarnedBadge[];
  lastRead: { bookSlug: string; chapter: number } | null;
  notificationsOn: boolean | null;
}

function json<T>(raw: string | undefined, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseBackupPayload(payloadJson: string | null | undefined): ReaderSnapshot {
  const p = json<Record<string, string>>(payloadJson ?? undefined, {});
  const dates = Array.from(new Set(json<unknown[]>(p['activity:dates'], []).filter(d => typeof d === 'string' && YMD_RE.test(d)) as string[])).sort();

  const rawPlans = json<Record<string, Record<string, unknown>>>(p['plan-completion:v1'], {});
  const plans: PlanProgress[] = [];
  for (const [slug, r] of Object.entries(rawPlans ?? {})) {
    if (!r || typeof r !== 'object') continue;
    const days = Array.isArray(r.completedDays) ? (r.completedDays as unknown[]).filter(n => typeof n === 'number') as number[] : [];
    plans.push({
      slug,
      completedDays: days,
      firstStartedAt: typeof r.firstStartedAt === 'number' ? r.firstStartedAt : null,
      finishedAt: typeof r.finishedAt === 'number' ? r.finishedAt : null,
      lastDayYmd: typeof r.lastDayYmd === 'string' ? r.lastDayYmd : null,
    });
  }

  const rawBadges = json<Record<string, { firstAwardedAt?: number }>>(p['achievements:v1'], {});
  const badges: EarnedBadge[] = [];
  for (const [id, r] of Object.entries(rawBadges ?? {})) {
    if (r && typeof r === 'object' && typeof r.firstAwardedAt === 'number') badges.push({ id, firstAwardedAt: r.firstAwardedAt });
  }
  badges.sort((a, b) => a.firstAwardedAt - b.firstAwardedAt);

  const lr = json<{ bookSlug?: string; chapter?: number }>(p['bible:last-read'], {});
  const notif = json<{ enabled?: boolean }>(p['notifications:v1'], {});
  const hints = json<EmailProfileHints>(p['email:profile:v1'], {});

  return {
    locale: normalizeLocale(p['ui:lang:v1']),
    hints: hints && typeof hints === 'object' ? hints : {},
    signedUp: p['auth:signed-up:v1'] === '1',
    firstLaunchYmd: YMD_RE.test(p['daily-verses:first-launch-date'] ?? '') ? p['daily-verses:first-launch-date'] : null,
    activityDates: dates,
    lastActiveYmd: dates.length ? dates[dates.length - 1] : null,
    plans,
    // "Her Story" pieces (`story:`) and the False Friends deck (`deck:`) ride in
    // the same records (app 1.7.0) — neither is a started reading plan.
    planStarted: plans.some(pl => pl.completedDays.length > 0 && !/^(story|deck):/.test(pl.slug ?? '')),
    badges,
    lastRead: lr && typeof lr.bookSlug === 'string' && typeof lr.chapter === 'number' ? { bookSlug: lr.bookSlug, chapter: lr.chapter } : null,
    notificationsOn: typeof notif?.enabled === 'boolean' ? notif.enabled : null,
  };
}

// Consecutive-day streak ending on `todayYmd` or the day before (the app's
// own definition: a streak is alive until a full day has been missed).
export function currentStreak(dates: string[], todayYmd: string): number {
  if (!dates.length) return 0;
  const set = new Set(dates);
  const day = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86_400_000; };
  const fmt = (n: number) => { const t = new Date(n * 86_400_000); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`; };
  let cursor = day(todayYmd);
  if (!set.has(fmt(cursor))) cursor -= 1;
  let n = 0;
  while (set.has(fmt(cursor))) { n++; cursor -= 1; }
  return n;
}
