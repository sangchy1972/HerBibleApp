import {
  LEXICON_GUIDE_DEFAULT, LEXICON_GUIDE_MAX_POPUPS, LEXICON_GUIDE_MAX_SHOWS, LEXICON_GUIDE_SEEN, parseLexiconGuide,
  lexiconGuideDue, lexiconGuideWordEligible, lexiconGuideSheetEligible,
  notePopupShown, noteLongPressed, noteSheetShown, noteAcknowledged, pickGuideWord,
  type LexiconGuideWordContext,
} from '../src/state/lexiconGuide';
import type { TaggedSegment } from '../src/constants/lexicon';

// The lexicon (word-study) guide's rules (owner 2026-10-02): a popup offered
// up to three times — first eligible visit, the next calendar day, then a
// week later — a spotlight behind its "Show me", a sheet callout offered at
// most twice, all retired for good on "Got it" or on a long-press of her own.

const OK: LexiconGuideWordContext = {
  tagged: true, readerGuideIdle: true, readerGuideSeen: true, shownThisSession: false, blocked: false,
};
const DAY = 86_400_000;
// Noon, local: a day step never lands on a DST edge or a midnight.
const T0 = new Date(2026, 0, 10, 12).getTime();

describe('persisted record', () => {
  it('no record → defaults; a broken record → behaves as fully seen', () => {
    expect(parseLexiconGuide(null)).toEqual(LEXICON_GUIDE_DEFAULT);
    expect(parseLexiconGuide('')).toEqual(LEXICON_GUIDE_DEFAULT);
    const broken = parseLexiconGuide('{not json');
    expect(broken).toEqual(LEXICON_GUIDE_SEEN);
    expect(lexiconGuideWordEligible(broken, OK, T0)).toBe(false);
    expect(lexiconGuideSheetEligible(broken)).toBe(false);
    expect(lexiconGuideWordEligible(parseLexiconGuide('"a string"'), OK, T0)).toBe(false);
  });
  it('sanitises so NaN, negatives or junk can never defeat the caps', () => {
    const p = parseLexiconGuide(JSON.stringify({ shows: ['x', -3, 5], sheetShown: -3, longPressed: 'yes', acknowledged: 0 }));
    expect(p).toEqual({ shows: [5], sheetShown: 0, longPressed: false, acknowledged: false });
    expect(parseLexiconGuide(JSON.stringify({ shows: [1, 2, 3, 4] })).shows).toEqual([2, 3, 4]);
  });
  it('a record from before the cadence keeps its spotlight count as shows long ago', () => {
    const two = parseLexiconGuide(JSON.stringify({ wordShown: 2, sheetShown: 1 }));
    expect(two.shows).toEqual([0, 0]);
    expect(lexiconGuideDue(two, T0)).toBe(true);           // owed the third
    expect(lexiconGuideDue(parseLexiconGuide(JSON.stringify({ wordShown: 7 })), T0)).toBe(false);
  });
  it('round-trips', () => {
    const p = noteSheetShown(notePopupShown(LEXICON_GUIDE_DEFAULT, T0));
    expect(parseLexiconGuide(JSON.stringify(p))).toEqual(p);
  });
});

describe('the popup cadence', () => {
  it('first visit, the next calendar day, then a week later — three in all', () => {
    const s0 = LEXICON_GUIDE_DEFAULT;
    expect(lexiconGuideDue(s0, T0)).toBe(true);
    const s1 = notePopupShown(s0, T0);
    expect(lexiconGuideDue(s1, T0 + 3 * 3_600_000)).toBe(false);      // same day: no
    expect(lexiconGuideDue(s1, T0 + DAY)).toBe(true);                 // tomorrow: yes
    const s2 = notePopupShown(s1, T0 + DAY);
    expect(lexiconGuideDue(s2, T0 + 6 * DAY)).toBe(false);            // five days later: no
    expect(lexiconGuideDue(s2, T0 + 8 * DAY)).toBe(true);             // a week after the second: yes
    const s3 = notePopupShown(s2, T0 + 8 * DAY);
    expect(s3.shows).toHaveLength(LEXICON_GUIDE_MAX_POPUPS);
    expect(lexiconGuideDue(s3, T0 + 400 * DAY)).toBe(false);          // never again
  });
  it('a show stamped just before midnight is owed again right after it', () => {
    const late = new Date(2026, 0, 10, 23, 50).getTime();
    const s1 = notePopupShown(LEXICON_GUIDE_DEFAULT, late);
    expect(lexiconGuideDue(s1, late + 20 * 60_000)).toBe(true);
  });
  it('needs a tagged verse, an idle and already-seen reader tour, a fresh session and a clear reader', () => {
    for (const k of Object.keys(OK) as (keyof LexiconGuideWordContext)[]) {
      const flipped = { ...OK, [k]: !OK[k] };
      expect([k, lexiconGuideWordEligible(LEXICON_GUIDE_DEFAULT, flipped, T0)]).toEqual([k, false]);
    }
    expect(lexiconGuideWordEligible(LEXICON_GUIDE_DEFAULT, OK, T0)).toBe(true);
  });
  it('never shows to a user who already long-presses, or after the sheet callout was acknowledged', () => {
    expect(lexiconGuideWordEligible(noteLongPressed(LEXICON_GUIDE_DEFAULT), OK, T0)).toBe(false);
    expect(lexiconGuideWordEligible(noteAcknowledged(LEXICON_GUIDE_DEFAULT), OK, T0)).toBe(false);
  });
  it('noteLongPressed is idempotent', () => {
    const once = noteLongPressed(LEXICON_GUIDE_DEFAULT);
    expect(noteLongPressed(once)).toBe(once);
  });
});

describe('the sheet callout', () => {
  it('shows on at most two openings and retires on Got it', () => {
    let s = LEXICON_GUIDE_DEFAULT;
    expect(lexiconGuideSheetEligible(s)).toBe(true);
    s = noteSheetShown(s);
    expect(lexiconGuideSheetEligible(s)).toBe(true);
    s = noteSheetShown(s);
    expect(s.sheetShown).toBe(LEXICON_GUIDE_MAX_SHOWS);
    expect(lexiconGuideSheetEligible(s)).toBe(false);
    expect(lexiconGuideSheetEligible(noteAcknowledged(LEXICON_GUIDE_DEFAULT))).toBe(false);
  });
  it('acknowledging also records the gesture as known', () => {
    expect(noteAcknowledged(LEXICON_GUIDE_DEFAULT)).toEqual({ ...LEXICON_GUIDE_DEFAULT, acknowledged: true, longPressed: true });
  });
});

describe('pickGuideWord', () => {
  const gen11: TaggedSegment[] = [
    ['In the beginning', 'H7225', ''], ' ', ['God', 'H430', ''], ' ', ['created', 'H1254', 'TH8804'], ' ',
    ['the', 'H853', ''], ' heaven and the earth.',
  ];
  it('prefers a single content word of three or more letters over a leading phrase', () => {
    expect(pickGuideWord(gen11)).toEqual({ index: 2, text: 'God' });
  });
  it('falls back to a phrase when no single word qualifies', () => {
    expect(pickGuideWord([['In the beginning', 'H7225', ''], ' ', ['the', 'H853', ''], ' x'])).toEqual({ index: 0, text: 'In the beginning' });
  });
  it('skips the article / object marker and short words', () => {
    expect(pickGuideWord([['the', 'G3588', 'T-NSM'], ' ', ['of', 'G1234', ''], ' ', ['Word', 'G3056', 'N-NSM']])).toEqual({ index: 4, text: 'Word' });
    expect(pickGuideWord([['the', 'G3588', 'T-NSM'], ' ', ['Word', 'G3588 G3056', 'T-NSM N-NSM']])).toEqual({ index: 2, text: 'Word' });
  });
  it('nothing usable → null', () => {
    expect(pickGuideWord(undefined)).toBeNull();
    expect(pickGuideWord([])).toBeNull();
    expect(pickGuideWord(['plain text only'])).toBeNull();
    expect(pickGuideWord([['the', 'H853', '']])).toBeNull();
  });
});
