import {
  LEXICON_GUIDE_DEFAULT, LEXICON_GUIDE_MAX_SHOWS, parseLexiconGuide,
  lexiconGuideWordEligible, lexiconGuideSheetEligible,
  noteWordShown, noteLongPressed, noteSheetShown, noteAcknowledged, pickGuideWord,
  type LexiconGuideWordContext,
} from '../src/state/lexiconGuide';
import type { TaggedSegment } from '../src/constants/lexicon';

// The lexicon (word-study) guide's rules (owner 2026-09-18): two steps, each
// offered at most twice, retired for good on "Got it", and never a spotlight
// for a user who already long-presses on her own.

const OK: LexiconGuideWordContext = {
  tagged: true, readerGuideIdle: true, readerGuideSeen: true, shownThisSession: false, blocked: false,
};

describe('persisted record', () => {
  it('no record → defaults; a broken record → behaves as fully seen', () => {
    expect(parseLexiconGuide(null)).toEqual(LEXICON_GUIDE_DEFAULT);
    expect(parseLexiconGuide('')).toEqual(LEXICON_GUIDE_DEFAULT);
    const broken = parseLexiconGuide('{not json');
    expect(lexiconGuideWordEligible(broken, OK)).toBe(false);
    expect(lexiconGuideSheetEligible(broken)).toBe(false);
    expect(lexiconGuideWordEligible(parseLexiconGuide('"a string"'), OK)).toBe(false);
  });
  it('sanitises counts so NaN or negatives can never defeat the caps', () => {
    const p = parseLexiconGuide(JSON.stringify({ wordShown: 'x', sheetShown: -3, longPressed: 'yes', acknowledged: 0 }));
    expect(p).toEqual({ wordShown: 0, sheetShown: 0, longPressed: false, acknowledged: false });
    expect(parseLexiconGuide(JSON.stringify({ wordShown: 1.7 })).wordShown).toBe(1);
  });
  it('round-trips', () => {
    const p = noteSheetShown(noteWordShown(LEXICON_GUIDE_DEFAULT));
    expect(parseLexiconGuide(JSON.stringify(p))).toEqual(p);
  });
});

describe('the spotlight step', () => {
  it('runs when everything lines up, and at most twice', () => {
    let s = LEXICON_GUIDE_DEFAULT;
    expect(lexiconGuideWordEligible(s, OK)).toBe(true);
    s = noteWordShown(s);
    expect(lexiconGuideWordEligible(s, OK)).toBe(true);
    s = noteWordShown(s);
    expect(s.wordShown).toBe(LEXICON_GUIDE_MAX_SHOWS);
    expect(lexiconGuideWordEligible(s, OK)).toBe(false);
  });
  it('needs a tagged verse, an idle and already-seen reader tour, a fresh session and a clear reader', () => {
    for (const k of Object.keys(OK) as (keyof LexiconGuideWordContext)[]) {
      const flipped = { ...OK, [k]: !OK[k] };
      expect([k, lexiconGuideWordEligible(LEXICON_GUIDE_DEFAULT, flipped)]).toEqual([k, false]);
    }
  });
  it('never shows to a user who already long-presses, or after the sheet callout was acknowledged', () => {
    expect(lexiconGuideWordEligible(noteLongPressed(LEXICON_GUIDE_DEFAULT), OK)).toBe(false);
    expect(lexiconGuideWordEligible(noteAcknowledged(LEXICON_GUIDE_DEFAULT), OK)).toBe(false);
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
