// Rules for the lexicon (word-study) guide — pure, unit-tested.
//
// Owner 2026-09-18: the long-press is invisible until someone tells her, so
// the reader teaches it in TWO steps, each offered up to TWICE:
//   word   a spotlight on the first verse with one word marked — "press and
//          hold this word". The hole is interactive: the long-press IS the
//          step succeeding, and it opens the sheet, where step two lives.
//   sheet  a callout at the top of the word-study sheet — "this is the word
//          behind the English" — acknowledged with one tap.
// Both counters burn on display (a crash mid-guide cannot loop it); the
// spotlight runs at most once per app session (the second offer is for a
// later visit); and the whole guide retires the moment she acknowledges the
// sheet callout. A user who long-presses on her own never sees the spotlight:
// the gesture is the only thing it teaches.
import { isParticle, primaryStrongs, type TaggedSegment } from '../constants/lexicon';

export const LEXICON_GUIDE_MAX_SHOWS = 2;

export interface LexiconGuidePersisted {
  /** Lifetime displays of the spotlight step. */
  wordShown: number;
  /** Lifetime displays of the sheet callout. */
  sheetShown: number;
  /** She has opened the sheet at least once (guided or on her own). */
  longPressed: boolean;
  /** She tapped "Got it" on the sheet callout — the guide is over. */
  acknowledged: boolean;
}

export const LEXICON_GUIDE_DEFAULT: LexiconGuidePersisted = {
  wordShown: 0, sheetShown: 0, longPressed: false, acknowledged: false,
};

/** Storage → state. No record → defaults. An unreadable record → behave as
 *  fully seen: a parse failure must never defeat the lifetime caps. */
export function parseLexiconGuide(raw: string | null | undefined): LexiconGuidePersisted {
  if (raw == null || raw === '') return LEXICON_GUIDE_DEFAULT;
  try {
    const p = JSON.parse(raw) as Partial<Record<keyof LexiconGuidePersisted, unknown>> | null;
    if (!p || typeof p !== 'object') throw new Error('shape');
    const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return {
      wordShown: count(p.wordShown),
      sheetShown: count(p.sheetShown),
      longPressed: p.longPressed === true,
      acknowledged: p.acknowledged === true,
    };
  } catch {
    return { ...LEXICON_GUIDE_DEFAULT, wordShown: LEXICON_GUIDE_MAX_SHOWS, sheetShown: LEXICON_GUIDE_MAX_SHOWS };
  }
}

export interface LexiconGuideWordContext {
  /** A tagged verse with a usable target word is on screen. */
  tagged: boolean;
  /** The first-visit reader tour is not running … */
  readerGuideIdle: boolean;
  /** … and has already been seen, in an EARLIER session. Never two tours in
   *  one sitting, never a spotlight over the reader tour. */
  readerGuideSeen: boolean;
  /** The spotlight already ran this app session. */
  shownThisSession: boolean;
  /** The drawer, the player, the verse toolbar or a sheet is up on the reader. */
  blocked: boolean;
}

/** May the spotlight step start now? */
export function lexiconGuideWordEligible(s: LexiconGuidePersisted, c: LexiconGuideWordContext): boolean {
  if (s.acknowledged || s.longPressed) return false;
  if (s.wordShown >= LEXICON_GUIDE_MAX_SHOWS) return false;
  return c.tagged && c.readerGuideIdle && c.readerGuideSeen && !c.shownThisSession && !c.blocked;
}

/** May the sheet callout show on this opening of the sheet? */
export function lexiconGuideSheetEligible(s: LexiconGuidePersisted): boolean {
  return !s.acknowledged && s.sheetShown < LEXICON_GUIDE_MAX_SHOWS;
}

export const noteWordShown = (s: LexiconGuidePersisted): LexiconGuidePersisted =>
  ({ ...s, wordShown: s.wordShown + 1 });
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
