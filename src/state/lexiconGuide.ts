// Rules for the lexicon (word-study) guide — pure, unit-tested.
//
// The long-press is invisible until someone tells her, so the reader teaches
// it in a popup and a bubble, on a cadence the owner set on 2026-10-02:
//   popup  a photo card on the reader — "every word has a story", Show me /
//          Not now. Offered to anyone who has never opened the word study, up
//          to THREE times: the first eligible visit, the next calendar day if
//          she still has not used it on her own, then seven days after that.
//   word   "Show me" → a spotlight on the first verse with one word marked —
//          "press and hold this word". The hole is interactive: the long-press
//          IS the step succeeding, and it opens the sheet, where the callout
//          lives.
//   sheet  a callout at the top of the word-study sheet — "this is the word
//          behind the English" — acknowledged with one tap (at most twice).
// The popup burns its show on DISPLAY (a crash mid-guide cannot loop it);
// the guide runs at most once per app session; and the whole thing retires
// the moment she long-presses on her own or acknowledges the sheet callout.
import { isParticle, primaryStrongs, type TaggedSegment } from '../constants/lexicon';

/** Sheet callout: lifetime displays. */
export const LEXICON_GUIDE_MAX_SHOWS = 2;
/** The popup: three reminders, then silence (owner 2026-10-02). */
export const LEXICON_GUIDE_MAX_POPUPS = 3;
/** Calendar days that must pass after reminder n before reminder n+1. */
export const LEXICON_GUIDE_GAP_DAYS: readonly number[] = [1, 7];

export interface LexiconGuidePersisted {
  /** When each popup was displayed (ms), oldest first; at most MAX_POPUPS. */
  shows: number[];
  /** Lifetime displays of the sheet callout. */
  sheetShown: number;
  /** She has opened the sheet at least once (guided or on her own). */
  longPressed: boolean;
  /** She tapped "Got it" on the sheet callout — the guide is over. */
  acknowledged: boolean;
}

export const LEXICON_GUIDE_DEFAULT: LexiconGuidePersisted = {
  shows: [], sheetShown: 0, longPressed: false, acknowledged: false,
};

/** A record that behaves as fully seen. */
export const LEXICON_GUIDE_SEEN: LexiconGuidePersisted = {
  shows: Array.from({ length: LEXICON_GUIDE_MAX_POPUPS }, () => 0), sheetShown: LEXICON_GUIDE_MAX_SHOWS, longPressed: false, acknowledged: false,
};

/** Storage → state. No record → defaults. An unreadable record → behave as
 *  fully seen: a parse failure must never defeat the lifetime caps. A record
 *  from before the cadence (`wordShown` count, 2026-09-18) keeps its count as
 *  that many shows "long ago", so she is owed only what is left of the three. */
export function parseLexiconGuide(raw: string | null | undefined): LexiconGuidePersisted {
  if (raw == null || raw === '') return LEXICON_GUIDE_DEFAULT;
  try {
    const p = JSON.parse(raw) as Partial<Record<keyof LexiconGuidePersisted | 'wordShown', unknown>> | null;
    if (!p || typeof p !== 'object') throw new Error('shape');
    const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    const shows = Array.isArray(p.shows)
      ? p.shows.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
      : Array.from({ length: Math.min(count(p.wordShown), LEXICON_GUIDE_MAX_POPUPS) }, () => 0);
    return {
      shows: shows.slice(-LEXICON_GUIDE_MAX_POPUPS),
      sheetShown: count(p.sheetShown),
      longPressed: p.longPressed === true,
      acknowledged: p.acknowledged === true,
    };
  } catch {
    return LEXICON_GUIDE_SEEN;
  }
}

/** Local calendar day as a number — "the next day" means the next date on her
 *  clock, not 24 hours later. */
function localDay(ms: number): number {
  return Math.floor((ms - new Date(ms).getTimezoneOffset() * 60_000) / 86_400_000);
}

/** Is a popup owed at `now`: none yet, or the gap since the last one has passed? */
export function lexiconGuideDue(s: LexiconGuidePersisted, now: number): boolean {
  const n = s.shows.length;
  if (n >= LEXICON_GUIDE_MAX_POPUPS) return false;
  if (n === 0) return true;
  const gap = LEXICON_GUIDE_GAP_DAYS[Math.min(n - 1, LEXICON_GUIDE_GAP_DAYS.length - 1)];
  return localDay(now) - localDay(s.shows[n - 1]) >= gap;
}

export interface LexiconGuideWordContext {
  /** A tagged verse with a usable target word is on screen. */
  tagged: boolean;
  /** The first-visit reader tour is not running … */
  readerGuideIdle: boolean;
  /** … and has already been seen, in an EARLIER session. Never two tours in
   *  one sitting, never a popup over the reader tour. */
  readerGuideSeen: boolean;
  /** The guide already ran this app session. */
  shownThisSession: boolean;
  /** The drawer, the player, the verse toolbar or a sheet is up on the reader. */
  blocked: boolean;
}

/** May the guide (popup, then spotlight) start now? */
export function lexiconGuideWordEligible(s: LexiconGuidePersisted, c: LexiconGuideWordContext, now: number): boolean {
  if (s.acknowledged || s.longPressed) return false;
  if (!lexiconGuideDue(s, now)) return false;
  return c.tagged && c.readerGuideIdle && c.readerGuideSeen && !c.shownThisSession && !c.blocked;
}

/** May the sheet callout show on this opening of the sheet? */
export function lexiconGuideSheetEligible(s: LexiconGuidePersisted): boolean {
  return !s.acknowledged && s.sheetShown < LEXICON_GUIDE_MAX_SHOWS;
}

export const notePopupShown = (s: LexiconGuidePersisted, now: number): LexiconGuidePersisted =>
  ({ ...s, shows: [...s.shows, now].slice(-LEXICON_GUIDE_MAX_POPUPS) });
export const noteLongPressed = (s: LexiconGuidePersisted): LexiconGuidePersisted =>
  (s.longPressed ? s : { ...s, longPressed: true });
export const noteSheetShown = (s: LexiconGuidePersisted): LexiconGuidePersisted =>
  ({ ...s, sheetShown: s.sheetShown + 1 });
export const noteAcknowledged = (s: LexiconGuidePersisted): LexiconGuidePersisted =>
  ({ ...s, acknowledged: true, longPressed: true });

export interface LexiconGuideWord { index: number; text: string }

/**
 * The word to mark in a verse: the first tagged span whose content number is
 * not the article / object marker, preferring a single word of three or more
 * letters. A phrase span ("In the beginning") is the fallback, not the first
 * choice — the bubble names the word, and one word reads better than three.
 */
export function pickGuideWord(segs: TaggedSegment[] | null | undefined): LexiconGuideWord | null {
  if (!segs || !segs.length) return null;
  let fallback: LexiconGuideWord | null = null;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (typeof s === 'string' || !Array.isArray(s)) continue;
    const text = String(s[0] ?? '').trim();
    const ids = String(s[1] ?? '').split(' ').filter(Boolean);
    if (!text || !ids.length || isParticle(primaryStrongs(ids))) continue;
    const letters = text.replace(/[^A-Za-z]/g, '').length;
    if (letters < 3) continue;
    if (!/\s/.test(text)) return { index: i, text };
    if (!fallback) fallback = { index: i, text };
  }
  return fallback;
}
