import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mood } from '../components/MoodEmoji';
import { EDITIONS, defaultEditionFor, editionById, isEditionId, type EditionId, type LanguageCode } from '../constants/editions';
import { hasSeasonSignal, seasonPool } from '../constants/lifeSeasons';
import type { MoodVerseEntry } from '../constants/moodVersesData';
import type { OnboardingAnswers } from '../state/OnboardingContext';
import type { NotifVerse } from '../state/notifVerse';
import { cardRefs, formatMoodRef, moodIds, moodPool, resolveCardText, resolveCardTextCached } from './moodVerses';

// The hourly verse banners follow her onboarding answers (owner 2026-09-24).
// Every reader used to get the same walk through the per-language daily-verse
// library; now a reader who told us what she is carrying gets the mood-verse
// pools (dev-guide §4) filtered to HER season — the bridge is each pool
// entry's `topic` (a Topics-index id) against `seasonPool(answers)`, the same
// map that deals the TouchPoints home card. Only the 15 hourly banners
// change: the morning / night reminders and the 10:00 / 21:00 extras keep the
// day's verse, because they must match the home card.
//
// Two rules that shape everything here:
//   • The BAKE reads the chapter cache only (`resolveCardTextCached`): it runs
//     inside the Notifee sync and the headless re-bake, where a fetch has no
//     place, and it must never throw — a miss falls back to the shared walk.
//   • The WARM (`warmPersonalBanners`, PrefetchManager wave H) is the only
//     network work, and it pulls exactly the chapters the next two days'
//     banners will ask for, through the reader's own cache.

/** OnboardingContext's KEY_ANSWERS — read here, never written. */
const ANSWERS_KEY = 'onboarding:answers:v1';
/** TranslationsContext's CURRENT_KEY (a bare edition id) and PREF_KEY
 *  ({ lang: editionId }) — the edition she reads, without the provider. */
const CURRENT_EDITION_KEY = 'bible:current-translation:v1';
const EDITION_PREF_KEY = 'bible:edition-by-lang:v1';
/** Byte-identical to DailyVersesContext / notifVerse: the install anchor the
 *  day index counts from, so the warm plans the days the bake will bake. */
const FIRST_LAUNCH_DATE_KEY = 'daily-verses:first-launch-date';

/** Below this many entries the walk repeats within a day or two; the moods
 *  her chips map to top the list up, and a list still shorter is not used. */
export const MIN_PERSONAL_ENTRIES = 30;
/** notifeeReminders.HOURLY_HOURS.length — not imported (that module pulls
 *  Notifee in); the plan only needs the count. */
export const HOURLY_SLOTS_PER_DAY = 15;
/** The daily walk's stride (notifVerse.bannerVerseForSlot) — the same formula,
 *  so her banners spread across the day the way the shared ones do. */
const STRIDE = 7;
/** Straight failures before the warm gives up (an offline launch costs six
 *  quick errors, not thirty). */
const WARM_MAX_FAILURES = 6;

/** Onboarding chip → the moods whose whole pool tops up a thin topic match. */
export const SEASON_MOODS: Readonly<Record<string, readonly Mood[]>> = {
  anxiety:   ['anxious', 'fearful', 'calm'],
  hope:      ['sad', 'faithful', 'blessed'],
  gratitude: ['blessed', 'happy'],
  family:    ['blessed', 'faithful'],
  marriage:  ['faithful', 'blessed'],
  belonging: ['sad', 'calm'],
  strength:  ['weak', 'faithful'],
  healing:   ['sad', 'weak'],
  identity:  ['blessed', 'faithful'],
  purpose:   ['faithful', 'happy'],
  faith:     ['faithful', 'calm'],
  sleep:     ['calm', 'anxious'],
};

// The bake asks for the list once per slot (15 times a sync); the answers are
// the only input, so the last list is kept by their JSON.
let entriesMemo: { key: string; entries: MoodVerseEntry[] } | null = null;

/**
 * Her banner pool: every mood-verse entry whose topic is in her season pool,
 * ordered by that topic's rank (strongest first) and `core` first within a
 * topic — the walk starts at the head of the list, so her first days carry
 * the best-known lines on what she named. Fewer than MIN_PERSONAL_ENTRIES →
 * topped up with the whole pools of the moods her chips map to, core first;
 * still fewer (goal or age alone, thin topics) → [] and the shared walk.
 * [] without a season signal. Never mutate the result (it is memoised).
 */
export function personalBannerEntries(answers: OnboardingAnswers | null | undefined): MoodVerseEntry[] {
  if (!answers || !hasSeasonSignal(answers)) return [];
  const key = JSON.stringify(answers);
  if (entriesMemo?.key === key) return entriesMemo.entries;
  const rank = new Map(seasonPool(answers).map((id, i) => [id, i]));
  const seen = new Set<string>();
  const entries: MoodVerseEntry[] = [];
  const take = (e: MoodVerseEntry) => { if (!seen.has(e.id)) { seen.add(e.id); entries.push(e); } };
  const all = moodIds().flatMap(m => moodPool(m).verses);
  all.filter(e => rank.has(e.topic))
    .sort((a, b) => (rank.get(a.topic)! - rank.get(b.topic)!) || (Number(b.core) - Number(a.core)))
    .forEach(take);
  if (entries.length < MIN_PERSONAL_ENTRIES) {
    const moods = [...new Set((answers.topics ?? []).flatMap(t => SEASON_MOODS[t] ?? []))];
    for (const m of moods) {
      const vs = moodPool(m).verses;
      [...vs.filter(v => v.core), ...vs.filter(v => !v.core)].forEach(take);
    }
  }
  if (entries.length < MIN_PERSONAL_ENTRIES) entries.length = 0;
  // A list of 35–98 entries divisible by the stride folds two of a day's 15
  // slots onto one verse (bannerVerseSlots.test documents the degenerate
  // case); dropping the last, weakest entry breaks the tie. ≥ 99 never folds.
  if (entries.length > 0 && entries.length % STRIDE === 0) entries.pop();
  entriesMemo = { key, entries };
  return entries;
}

/** The entry for a banner: the daily walk's own formula, so a re-sync arms
 *  the SAME verse for the same slot and consecutive slots land far apart. */
export function personalBannerPick(entries: readonly MoodVerseEntry[], elapsedDays: number, slot: number): MoodVerseEntry | null {
  const n = entries.length;
  if (n === 0) return null;
  const idx = (((elapsedDays + slot * STRIDE) % n) + n) % n;
  return entries[idx];
}

/** The distinct entries the next `days` days' banners will need, today first —
 *  what the warm pulls (≤ slotsPerDay × days). */
export function personalBannerPlan(answers: OnboardingAnswers | null | undefined, elapsedDays: number, slotsPerDay = HOURLY_SLOTS_PER_DAY, days = 2): MoodVerseEntry[] {
  const entries = personalBannerEntries(answers);
  const seen = new Set<string>();
  const out: MoodVerseEntry[] = [];
  for (let d = 0; d < days; d += 1) {
    for (let s = 0; s < slotsPerDay; s += 1) {
      const e = personalBannerPick(entries, elapsedDays + d, s);
      if (e && !seen.has(e.id)) { seen.add(e.id); out.push(e); }
    }
  }
  return out;
}

const isLanguageCode = (v: string): v is LanguageCode => EDITIONS.some(e => e.code === v);

/** Her stored answers; null when there are none or the row is not an object. */
export async function readAnswers(): Promise<OnboardingAnswers | null> {
  try {
    const raw = await AsyncStorage.getItem(ANSWERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const a = parsed as OnboardingAnswers;
    return {
      ...(typeof a.goal === 'string' ? { goal: a.goal } : {}),
      ...(typeof a.age === 'string' ? { age: a.age } : {}),
      ...(Array.isArray(a.topics) ? { topics: a.topics.filter((t): t is string => typeof t === 'string') } : {}),
    };
  } catch {
    return null;
  }
}

/** The edition she reads in `lang`, as TranslationsContext would resolve it
 *  without the provider: the committed edition when it is of this language
 *  (its chapters are the cached ones), else her pick for the language, else
 *  the language's default. Null for a language the app has no Bible in. */
export async function readEditionId(lang: string): Promise<EditionId | null> {
  if (!isLanguageCode(lang)) return null;
  try {
    const [current, prefs] = await Promise.all([AsyncStorage.getItem(CURRENT_EDITION_KEY), AsyncStorage.getItem(EDITION_PREF_KEY)]);
    if (isEditionId(current) && editionById(current).code === lang) return current;
    const pref: unknown = prefs ? (JSON.parse(prefs) as Record<string, unknown>)[lang] : null;
    if (isEditionId(pref) && editionById(pref).code === lang) return pref;
  } catch { /* the default below */ }
  return defaultEditionFor(lang);
}

/**
 * The banner for (`elapsedDays`, `slot`) from HER pool — null when she has no
 * answers, the language has no Bible, or the chapter is not on disk yet, and
 * the caller (notifVerse.bannerVerseForSlot) falls back to the shared walk.
 * Cache only, never throws: this runs in the Notifee sync and the headless
 * re-bake.
 */
export async function personalBannerVerse(lang: string, elapsedDays: number, slot: number): Promise<NotifVerse | null> {
  try {
    const entry = personalBannerPick(personalBannerEntries(await readAnswers()), elapsedDays, slot);
    if (!entry) return null;
    const editionId = await readEditionId(lang);
    if (!editionId) return null;
    const edition = editionById(editionId);
    const text = await resolveCardTextCached(entry, edition);
    return text ? { reference: formatMoodRef(edition, cardRefs(entry, edition)), text } : null;
  } catch {
    return null;
  }
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Byte-identical to notifVerse.daysBetween — the warm must plan the day index
// the bake will compute, or it warms the wrong verses.
function daysBetween(fromYmd: string, toYmd: string): number {
  const a = new Date(fromYmd + 'T00:00:00');
  const b = new Date(toYmd + 'T00:00:00');
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
}

/**
 * Launch-time warm (PrefetchManager wave H): the chapters behind today's and
 * tomorrow's hourly banners for the edition she reads, through the reader's
 * own cache — ≤ 30 chapter reads (~3.4 KB each), cache hits after day one.
 * Sequential, best-effort, stops after WARM_MAX_FAILURES straight failures;
 * never throws. A reader without answers costs one storage read.
 */
export async function warmPersonalBanners(lang: string, now: Date = new Date()): Promise<void> {
  try {
    const answers = await readAnswers();
    if (!personalBannerEntries(answers).length) return;
    const editionId = await readEditionId(lang);
    if (!editionId) return;
    const edition = editionById(editionId);
    const firstLaunch = (await AsyncStorage.getItem(FIRST_LAUNCH_DATE_KEY)) || ymd(now);
    const plan = personalBannerPlan(answers, daysBetween(firstLaunch, ymd(now)));
    let failures = 0;
    for (const entry of plan) {
      try { await resolveCardText(entry, edition); failures = 0; } catch { failures += 1; }
      if (failures >= WARM_MAX_FAILURES) return;
    }
  } catch { /* best-effort — the bake falls back to the shared walk */ }
}
