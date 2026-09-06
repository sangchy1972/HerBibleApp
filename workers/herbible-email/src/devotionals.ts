// The weekly devotional series — 20 issues × 7 locales bundled from the content
// team's pack by scripts/build_devotionals.ts (verse text from the corpus, plan
// cards from data/plans.json). Calendar-synchronised: every reader receives the
// same issue in a given week — W01 on the first Wednesday on/after
// DEVOTIONAL_START_YMD, then one a week; past the last issue the series pauses
// until the next batch is bundled. A reader the Wednesday could not serve
// (allowance, caps) gets a second chance on Thursday.
import devotionalsJson from '../data/devotionals.json';
import { daysBetweenYmd, ymdAddDays } from './schedule';
import type { Locale } from './types';

export interface DevotionalPlan { slug: string; title: string; days: number; cover: string }
export interface DevotionalLocale {
  theme_title: string; theme_hook: string; theme_subhook: string; opening_quote: string;
  empathy_paragraph: string; scripture_transition: string; reflection_paragraph: string; closing_line: string;
  greeting: string; author_note: string; invitation: string; sign_off: string;
  verse_ref: string; verse_text: string; verse_local: string; author_name: string;
  plans: DevotionalPlan[];
}
export interface DevotionalIssue {
  id: string; week: number; theme_zh: string; group: string; kjv: string; hero: number | null;
  locales: Partial<Record<Locale, DevotionalLocale>>;
}

const DATA = devotionalsJson as unknown as { v: number; batch: string; issues: DevotionalIssue[] };
export const DEVOTIONAL_ISSUES: readonly DevotionalIssue[] = DATA.issues;
export const DEVOTIONAL_EMAIL_ID = 'content_weekly_devotional';
export const DEVOTIONAL_WEEKDAY = 3;                                   // Wednesday
export const DEVOTIONAL_WINDOW = { fromHour: 12, toHour: 20, days: 2 }; // Wed 12:00 → Thu 20:59 local

// The Wednesday on/after the configured start — the series' week 0.
export function seriesStart(startYmd: string): string {
  const [y, m, d] = startYmd.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return ymdAddDays(startYmd, (DEVOTIONAL_WEEKDAY - weekday + 7) % 7);
}

// The issue a reader whose calendar reads `localYmd` is due — null before the
// start, past the batch, or outside the Wednesday/Thursday window.
export function issueForDate(localYmd: string, startYmd: string): DevotionalIssue | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd)) return null;
  const days = daysBetweenYmd(seriesStart(startYmd), localYmd);
  if (days < 0 || days % 7 >= DEVOTIONAL_WINDOW.days) return null;
  return DEVOTIONAL_ISSUES[Math.floor(days / 7)] ?? null;
}

export function inDevotionalWindow(local: { ymd: string; hour: number }, startYmd: string): DevotionalIssue | null {
  if (local.hour < DEVOTIONAL_WINDOW.fromHour || local.hour > DEVOTIONAL_WINDOW.toHour) return null;
  return issueForDate(local.ymd, startYmd);
}
