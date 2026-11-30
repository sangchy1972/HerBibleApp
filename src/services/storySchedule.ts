// The cadence maths of "Her Story" — pure (one constant import), unit-tested
// (dev-guide §11d).
//
// The anchor is PER DEVICE: the local date the feature first ran on this
// install. Every reader starts at story 1 — someone who installs after thirty
// stories exist still meets the first one, and no batch gap lands on every
// reader the same day. Days are local calendar days (ymd strings), the same
// clock the prayer records keep; never Date millis (DST).
import { STORY_CADENCE_DAYS } from '../constants/stories';

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
export const isYmd = (s: string | null | undefined): s is string => !!s && YMD.test(s);

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetweenYmd(from: string, to: string): number {
  const a = YMD.exec(from), b = YMD.exec(to);
  if (!a || !b) return 0;
  const ua = Date.UTC(+a[1], +a[2] - 1, +a[3]);
  const ub = Date.UTC(+b[1], +b[2] - 1, +b[3]);
  return Math.round((ub - ua) / 86_400_000);
}

export interface StoryPosition {
  /** Days since the anchor, clamped at 0 (a clock set back never rewinds the series). */
  elapsed: number;
  /** The story the card shows, 1-based; 0 when the catalogue is empty. */
  current: number;
  /** How many stories are open — the archive lists exactly these. */
  unlocked: number;
  /** Days until the next story would open (1 = tomorrow). */
  daysLeft: number;
  /** The series has run past the catalogue: the last story stays up. */
  exhausted: boolean;
  /** A next story exists in the catalogue (the "Next story in n days" caption is honest). */
  nextExists: boolean;
}

export function storyPosition(input: { startYmd: string; todayYmd: string; count: number; cadence?: number }): StoryPosition {
  const cadence = Math.max(1, Math.floor(input.cadence ?? STORY_CADENCE_DAYS));
  const count = Math.max(0, Math.floor(input.count));
  const elapsed = Math.max(0, daysBetweenYmd(input.startYmd, input.todayYmd));
  const n = Math.floor(elapsed / cadence) + 1;
  const exhausted = n > count;
  const current = count === 0 ? 0 : Math.min(n, count);
  return {
    elapsed,
    current,
    unlocked: current,
    daysLeft: cadence - (elapsed % cadence),
    exhausted,
    nextExists: n + 1 <= count,
  };
}

export type StoryCaption = { kind: 'tomorrow' } | { kind: 'days'; n: number } | { kind: 'moreSoon' };

/** The completed card's caption: when the next story opens, or that more are coming. */
export function storyCaption(pos: StoryPosition): StoryCaption {
  if (!pos.nextExists) return { kind: 'moreSoon' };
  return pos.daysLeft <= 1 ? { kind: 'tomorrow' } : { kind: 'days', n: pos.daysLeft };
}

/**
 * Choose which unlocked story belongs on the Home card:
 * - If any unlocked story is unread, return the EARLIEST unread one so a
 *   returning reader catches up through every newly published batch in order
 *   instead of skipping #7–#22 straight to #23.
 * - Once every unlocked story is read, keep the newest unlocked story up in
 *   its folded "completed" state.
 */
export function pickCurrentStory<T extends { id: string }>(
  unlockedAsc: readonly T[],
  isRead: (id: string) => boolean,
): T | null {
  if (unlockedAsc.length === 0) return null;
  const firstUnread = unlockedAsc.find(p => !isRead(p.id));
  return firstUnread ?? unlockedAsc[unlockedAsc.length - 1];
}
