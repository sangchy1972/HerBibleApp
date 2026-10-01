// The Activity timeline — every kind of thing a reader does, grouped by day.
// PURE: takes the stores' plain data and returns days, newest first, so the
// grouping/ordering rules are unit tests and the two readers (the Profile
// preview — latest three — and the full ActivityLog screen) can never drift.
//
// Owner 2026-09-06: "按日期排序，看到每一天都干了些什么" — prayers (and the
// streak flame when both are done), mood check-ins, chapters marked as read,
// plan days, quiz sets, plus the milestone log (badges, plan starts, puzzle
// pieces). Days without a trustworthy date are left out rather than invented.
import type { JourneyEntry } from './journeyLog';
import { isSidePlanSlug } from '../constants/planSlugs';

export interface TimelineInput {
  prayers: Readonly<Record<string, { m: boolean; e: boolean; mAt?: string; eAt?: string }>>;
  moods: Readonly<Record<string, { mood: string; note?: string; at: number }>>;
  dailyChapters: Readonly<Record<string, readonly string[]>>;
  dailyCounts: Readonly<Record<string, number>>;
  plans: Readonly<Record<string, { completedDays: number[]; dayDates?: Record<number, string>; finishedAt?: number }>>;
  quizDays: ReadonlyArray<{ ymd: string; sets: number; questions: number; firstPassWrong: number }>;
  journey: ReadonlyArray<JourneyEntry>;
}

export type ActivityItem =
  // `madeUp`: the completion landed on a LATER calendar day than the one it
  // counts for — a make-up (week strip, missed-prayer card, a reminder tapped
  // the morning after). The row says so instead of posing as that day's prayer.
  | { key: string; kind: 'prayer'; slot: 'morning' | 'evening'; at: number; timed: boolean; madeUp: boolean }
  | { key: string; kind: 'flame'; at: number; timed: boolean }
  | { key: string; kind: 'mood'; mood: string; note?: string; at: number; timed: boolean }
  | { key: string; kind: 'chapters'; count: number; chapters: string[]; at: number; timed: boolean }
  | { key: string; kind: 'planDay'; slug: string; day: number; at: number; timed: boolean }
  | { key: string; kind: 'planFinished'; slug: string; at: number; timed: boolean }
  | { key: string; kind: 'quiz'; sets: number; questions: number; right: number; at: number; timed: boolean }
  | { key: string; kind: 'journey'; entry: JourneyEntry; at: number; timed: boolean };

export interface ActivityDay { ymd: string; items: ActivityItem[] }

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');
export const ymdOf = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
// Local noon of a calendar day — the order anchor for events that carry a
// day but no clock time.
const noonOf = (ymd: string): number => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
};
const parseIso = (s: unknown): number | null => {
  if (typeof s !== 'string' || !s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
};

export function buildActivityTimeline(input: TimelineInput, opts: { maxDays?: number } = {}): ActivityDay[] {
  const byDay = new Map<string, ActivityItem[]>();
  const push = (ymd: string, item: ActivityItem) => {
    if (!YMD.test(ymd)) return;
    const list = byDay.get(ymd) ?? [];
    list.push(item);
    byDay.set(ymd, list);
  };

  for (const [ymd, r] of Object.entries(input.prayers)) {
    if (!r) continue;
    const mAt = parseIso(r.mAt), eAt = parseIso(r.eAt);
    if (r.m) push(ymd, { key: `prayer:m:${ymd}`, kind: 'prayer', slot: 'morning', at: mAt ?? noonOf(ymd) - 3_600_000 * 4, timed: mAt !== null, madeUp: mAt !== null && ymdOf(mAt) !== ymd });
    if (r.e) push(ymd, { key: `prayer:e:${ymd}`, kind: 'prayer', slot: 'evening', at: eAt ?? noonOf(ymd) + 3_600_000 * 8, timed: eAt !== null, madeUp: eAt !== null && ymdOf(eAt) !== ymd });
    if (r.m && r.e) {
      const both = mAt !== null && eAt !== null ? Math.max(mAt, eAt) : null;
      push(ymd, { key: `flame:${ymd}`, kind: 'flame', at: (both ?? noonOf(ymd) + 3_600_000 * 8) + 1, timed: both !== null });
    }
  }

  for (const [ymd, e] of Object.entries(input.moods)) {
    if (!e || typeof e.mood !== 'string') continue;
    const timed = Number.isFinite(e.at) && e.at > 0;
    push(ymd, { key: `mood:${ymd}`, kind: 'mood', mood: e.mood, note: e.note?.trim() || undefined, at: timed ? e.at : noonOf(ymd) + 1, timed });
  }

  const chapterDays = new Set([...Object.keys(input.dailyChapters), ...Object.keys(input.dailyCounts)]);
  for (const ymd of chapterDays) {
    const list = [...(input.dailyChapters[ymd] ?? [])];
    const count = Math.max(list.length, Number(input.dailyCounts[ymd]) || 0);
    if (count > 0) push(ymd, { key: `chapters:${ymd}`, kind: 'chapters', count, chapters: list, at: noonOf(ymd) + 2, timed: false });
  }

  for (const [slug, rec] of Object.entries(input.plans)) {
    if (!rec) continue;
    // A finished "Her Story" piece or "False Friends" deck (constants/planSlugs)
    // is one row — its finish — never a "day 1" row as well.
    if (isSidePlanSlug(slug)) {
      if (rec.finishedAt && Number.isFinite(rec.finishedAt)) push(ymdOf(rec.finishedAt), { key: `planDone:${slug}`, kind: 'planFinished', slug, at: rec.finishedAt, timed: true });
      continue;
    }
    for (const day of rec.completedDays ?? []) {
      const ymd = rec.dayDates?.[day];
      if (typeof ymd !== 'string') continue;   // pre-timeline completions have no honest date
      push(ymd, { key: `plan:${slug}:${day}`, kind: 'planDay', slug, day, at: noonOf(ymd) + 3, timed: false });
    }
    if (rec.finishedAt && Number.isFinite(rec.finishedAt)) {
      push(ymdOf(rec.finishedAt), { key: `planDone:${slug}`, kind: 'planFinished', slug, at: rec.finishedAt, timed: true });
    }
  }

  for (const q of input.quizDays) {
    if (!q || !(q.sets > 0)) continue;
    push(q.ymd, { key: `quiz:${q.ymd}`, kind: 'quiz', sets: q.sets, questions: q.questions, right: Math.max(0, q.questions - q.firstPassWrong), at: noonOf(q.ymd) + 4, timed: false });
  }

  for (const entry of input.journey) {
    if (!entry || !Number.isFinite(entry.at)) continue;
    push(ymdOf(entry.at), { key: `journey:${entry.id}`, kind: 'journey', entry, at: entry.at, timed: true });
  }

  const days = [...byDay.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([ymd, items]) => ({ ymd, items: items.sort((a, b) => b.at - a.at) }));
  return opts.maxDays ? days.slice(0, opts.maxDays) : days;
}

/** The newest N items across days — the Profile preview. */
export function latestActivity(days: ActivityDay[], n: number): ActivityItem[] {
  const out: ActivityItem[] = [];
  for (const d of days) {
    for (const it of d.items) { out.push(it); if (out.length >= n) return out; }
  }
  return out;
}
