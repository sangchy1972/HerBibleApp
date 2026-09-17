// Bible narration autoplay + sleep timer (user request 2026-09-16: "an
// autoplay option to continue reading after each chapter").
//
// Pure rules live here so they can be unit-tested; BibleScreen wires them to
// the one persistent expo-audio player (dev-guide §8b):
//   • mode 'next'   — at the chapter's end play straight on into the next
//                     chapter, across book boundaries, up to Revelation 22;
//   • mode 'repeat' — loop the current chapter: Android through the player's
//                     native `loop` (gapless, never reaches the chapter end),
//                     iOS in JS from the chapter-end event (its native loop
//                     restarts at 1.0× and drops the chosen speed);
//   • mode 'off'    — stop at the chapter end, the pre-2026-09-16 behaviour.
// The sleep timer is a wall-clock deadline (10–60 min in 10-min steps) that
// pauses the narration whatever the mode; at a chapter end past the deadline
// nothing advances.
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AutoplayMode = 'off' | 'next' | 'repeat';
export const AUTOPLAY_MODES: readonly AutoplayMode[] = ['off', 'next', 'repeat'];
// Continuous playback is what the request asked for; the option stays visible
// in the player so one tap turns it off or into a loop.
export const DEFAULT_AUTOPLAY_MODE: AutoplayMode = 'next';
export const SLEEP_STEPS_MIN: readonly number[] = [10, 20, 30, 40, 50, 60];
// How many consecutive chapters without a recording (EN/ES/PT catalog gaps)
// an auto-advance may skip before giving up — bounded so a hole in the
// catalog never turns into a HEAD-request storm.
export const MAX_MISSING_SKIP = 3;

const MODE_KEY = 'bible:autoplay:v1';

export interface ChapterPos { bookSlug: string; chapter: number }
export interface SleepTimer { until: number; minutes: number }

const isMode = (v: unknown): v is AutoplayMode => AUTOPLAY_MODES.includes(v as AutoplayMode);

export async function loadAutoplayMode(): Promise<AutoplayMode> {
  try {
    const v = await AsyncStorage.getItem(MODE_KEY);
    return isMode(v) ? v : DEFAULT_AUTOPLAY_MODE;
  } catch { return DEFAULT_AUTOPLAY_MODE; }
}

export function saveAutoplayMode(mode: AutoplayMode): void {
  AsyncStorage.setItem(MODE_KEY, mode).catch(() => {});
}

/** The chapter after `pos` in canonical order (Genesis 1 … Revelation 22), or
 *  null at the end of the Bible / for an unknown book. */
export function nextChapterPos(
  books: readonly { slug: string; chapters: number }[],
  pos: ChapterPos,
): ChapterPos | null {
  const idx = books.findIndex(b => b.slug === pos.bookSlug);
  if (idx < 0) return null;
  if (pos.chapter < books[idx].chapters) return { bookSlug: pos.bookSlug, chapter: pos.chapter + 1 };
  const next = books[idx + 1];
  return next ? { bookSlug: next.slug, chapter: 1 } : null;
}

/** Whole minutes left on a sleep timer (rounded up), 0 once it has passed, null when off. */
export function sleepMinutesLeft(until: number | null, now: number): number | null {
  if (until == null) return null;
  return Math.max(0, Math.ceil((until - now) / 60_000));
}

export type ChapterEndDecision = 'advance' | 'repeat' | 'stop' | 'none';

/** PURE: what happens when the narration reaches the end of a chapter. */
export function decideAtChapterEnd(opts: {
  mode: AutoplayMode;
  sleepUntil: number | null;
  now: number;
  hasNext: boolean;
}): ChapterEndDecision {
  if (opts.mode === 'off') return 'none';                  // the old behaviour: the chapter just ends
  if (opts.sleepUntil != null && opts.now >= opts.sleepUntil) return 'stop';
  if (opts.mode === 'repeat') return 'repeat';             // Android's native loop never gets here
  return opts.hasNext ? 'advance' : 'stop';
}

/** Whole minutes of a sleep timer already spent — true once the deadline passed. */
export function sleepDeadlinePassed(until: number | null, now: number): boolean {
  return until != null && now >= until;
}
