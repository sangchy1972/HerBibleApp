import {
  fnv1a32, show1611First, optionOrder, parseMarkdownLite, isolateHebrew, splitScripts, highlightRuns, resumeStage, nextCardId,
  deckStats, recordAnswer, recordCompleted, mergeFalseFriendsProgress, stripModernVersionSentences, NEXT_STAGE,
} from '../src/services/falseFriends';
import { FALSE_FRIENDS_CARDS, FALSE_FRIENDS_DECKS, FALSE_FRIENDS_DECK_VERSION } from '../src/constants/falseFriendsDeck';
import type { FalseFriendCard } from '../src/constants/falseFriends';

// The False Friends deck's rules (handoff spec v1.1). The shuffle, the
// markdown-lite renderer, the precomputed highlights, the resume rules and the
// progress bookkeeping — the parts a bug would corrupt silently.

const card = (id: string, rank: number, extra: Partial<FalseFriendCard> = {}): FalseFriendCard => ({
  id, deck: 'kjv-false-friends', rank, word: id, occurrences: '1', estimate: false, scope: 'word', ref: 'Genesis 1:1', book: 'genesis', chapter: 1, verse: 1,
  display: 'x', full: 'x', fullShown: true, ranges: [[0, 1]], question: 'q', modern: 'm', sense1611: 's', correct: 'option_1611',
  explanation: 'e', bullets: ['a', 'b', 'c'], related: [], relatedOtherDeck: [], rev: 'deadbeef', ...extra,
});

describe('the bundled decks (addendum A)', () => {
  it('is two decks — 100 + 89 — ranks contiguous per deck, ids unique across both, links resolve, sane ranges', () => {
    expect(FALSE_FRIENDS_DECK_VERSION).toBe('2.0');
    expect(FALSE_FRIENDS_DECKS.map(d => [d.id, d.title, d.cards.length])).toEqual([
      ['kjv-false-friends', 'False Friends', 100],
      ['kjv-false-friends-2', 'False Friends II', 89],
    ]);
    expect(FALSE_FRIENDS_CARDS).toHaveLength(189);
    const ids = new Set(FALSE_FRIENDS_CARDS.map(c => c.id));
    expect(ids.size).toBe(189);
    for (const d of FALSE_FRIENDS_DECKS) {
      const own = new Set(d.cards.map(c => c.id));
      d.cards.forEach((c, i) => {
        expect(c.deck).toBe(d.id);
        expect(c.rank).toBe(i + 1);
        expect(c.correct).toBe('option_1611');
        expect(c.bullets.length).toBeGreaterThanOrEqual(3);
        expect(c.bullets.length).toBeLessThanOrEqual(5);
        expect(c.fullShown).toBe(c.display === c.full);
        for (const r of c.related) expect(own.has(r)).toBe(true);
        for (const r of c.relatedOtherDeck) { expect(own.has(r)).toBe(false); expect(ids.has(r)).toBe(true); }
        for (const [s, e] of c.ranges) { expect(s).toBeGreaterThanOrEqual(0); expect(e).toBeGreaterThan(s); expect(e).toBeLessThanOrEqual(c.display.length); }
        expect(highlightRuns(c.display, c.ranges).some(r => r.hl)).toBe(true);
      });
    }
    // Deck I was written first: no forward links; Deck II carries 25.
    expect(FALSE_FRIENDS_DECKS[0].cards.every(c => c.relatedOtherDeck.length === 0)).toBe(true);
    expect(FALSE_FRIENDS_DECKS[1].cards.filter(c => c.relatedOtherDeck.length > 0)).toHaveLength(25);
  });

  it('continue = the lowest unfinished rank of Deck I, then of Deck II', () => {
    const [d1, d2] = FALSE_FRIENDS_DECKS;
    const allOfDeckOne = Object.fromEntries(d1.cards.map(c => [c.id, { completed: true }]));
    expect(nextCardId(FALSE_FRIENDS_CARDS, {})).toBe(d1.cards[0].id);
    expect(nextCardId(FALSE_FRIENDS_CARDS, allOfDeckOne)).toBe(d2.cards[0].id);
    expect(deckStats(d1.cards, allOfDeckOne).done).toBe(true);
    expect(deckStats(d2.cards, allOfDeckOne).completed).toBe(0);
  });
});

describe('option order (spec §4.2)', () => {
  it('is deterministic for an install and a card', () => {
    expect(fnv1a32('a')).toBe(fnv1a32('a'));
    expect(fnv1a32('a')).not.toBe(fnv1a32('b'));
    expect(optionOrder('inst', 'meat')).toEqual(optionOrder('inst', 'meat'));
  });
  it('shows the 1611 option first in 40–60 % of installs, for every card', () => {
    for (const id of ['meat', 'strange', 'coast', 'let', 'wink']) {
      let first = 0;
      for (let i = 0; i < 1000; i++) if (show1611First(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, id)) first += 1;
      expect(first).toBeGreaterThanOrEqual(400);
      expect(first).toBeLessThanOrEqual(600);
    }
  });
});

describe('markdown-lite', () => {
  it('splits bold and italic into runs and leaves everything else alone', () => {
    expect(parseMarkdownLite('Meat = food; **flesh** = *what we now call* meat.')).toEqual([
      { text: 'Meat = food; ' }, { text: 'flesh', b: true }, { text: ' = ' }, { text: 'what we now call', i: true }, { text: ' meat.' },
    ]);
    expect(parseMarkdownLite('plain')).toEqual([{ text: 'plain' }]);
    expect(parseMarkdownLite('')).toEqual([]);
  });
  it('isolates pointed Hebrew inside LTR text', () => {
    const runs = parseMarkdownLite('Hebrew לְאָכְלָה *ləʼoklâh*, "food" (HALOT).');
    expect(runs[0].text).toBe('Hebrew ⁨לְאָכְלָה⁩ ');
    expect(isolateHebrew('no hebrew')).toBe('no hebrew');
  });
  it('splits Hebrew and Greek runs off the Latin text for the system font', () => {
    expect(splitScripts('Hebrew \u2068לְאָכְלָה\u2069 and Greek βρῶμα brōma.')).toEqual([
      { text: 'Hebrew ', script: 'latin' }, { text: '\u2068לְאָכְלָה\u2069', script: 'hebrew' }, { text: ' and Greek ', script: 'latin' },
      { text: 'βρῶμα', script: 'greek' }, { text: ' brōma.', script: 'latin' },
    ]);
    expect(splitScripts('plain')).toEqual([{ text: 'plain', script: 'latin' }]);
  });
  it('every shipped explanation and bullet parses without stray asterisks', () => {
    for (const c of FALSE_FRIENDS_CARDS) {
      for (const field of [c.explanation, ...c.bullets]) {
        const runs = parseMarkdownLite(field);
        expect(runs.map(r => r.text).join('')).not.toContain('*');
      }
    }
  });
});

describe('highlights (spec §7.1)', () => {
  it('slices by precomputed ranges, two marks in one sentence included', () => {
    expect(highlightRuns('abcdef', [[1, 3], [4, 5]])).toEqual([
      { text: 'a', hl: false }, { text: 'bc', hl: true }, { text: 'd', hl: false }, { text: 'e', hl: true }, { text: 'f', hl: false },
    ]);
  });
  it('a bad range leaves the verse whole and unmarked — never a throw', () => {
    expect(highlightRuns('abc', [[2, 9]])).toEqual([{ text: 'abc', hl: false }]);
    expect(highlightRuns('abc', [[2, 3], [0, 1]])).toEqual([{ text: 'abc', hl: false }]);
    expect(highlightRuns('abc', [])).toEqual([{ text: 'abc', hl: false }]);
  });
});

describe('resume (spec §3.3) and the stage order', () => {
  it('S0 → S1 → S2 → S3 → S4, forward only', () => {
    expect(NEXT_STAGE).toEqual({ S0: 'S1', S1: 'S2', S2: 'S3', S3: 'S4', S4: null });
  });
  it('a stored answer replays at S2; a completed card opens in review; an old rev is discarded', () => {
    expect(resumeStage(undefined, 'r1')).toEqual({ stage: 'S0', answered: null, review: false });
    expect(resumeStage({ answered: 'option_modern', rev: 'r1' }, 'r1')).toEqual({ stage: 'S2', answered: 'option_modern', review: false });
    expect(resumeStage({ answered: 'option_modern', rev: 'r0' }, 'r1')).toEqual({ stage: 'S0', answered: null, review: false });
    expect(resumeStage({ answered: 'option_1611', rev: 'r1', completed: true }, 'r1')).toEqual({ stage: 'S4', answered: 'option_1611', review: true });
    expect(resumeStage({ answered: 'option_1611', rev: 'r0', completed: true }, 'r1')).toEqual({ stage: 'S4', answered: null, review: true });
  });
});

describe('progress', () => {
  const cards = [card('a', 1), card('b', 2), card('c', 3)];
  it('continue = the lowest unfinished rank; stats count completions and modern picks', () => {
    let p = {};
    expect(nextCardId(cards, p)).toBe('a');
    p = recordAnswer(p, 'a', 'option_modern', 'deadbeef', 10);
    p = recordCompleted(p, 'a', 11);
    expect(nextCardId(cards, p)).toBe('b');
    expect(deckStats(cards, p)).toEqual({ completed: 1, total: 3, modernChosen: 1, done: false });
    p = recordCompleted(recordAnswer(p, 'b', 'option_1611', 'deadbeef', 20), 'b', 21);
    p = recordCompleted(recordAnswer(p, 'c', 'option_modern', 'deadbeef', 30), 'c', 31);
    expect(nextCardId(cards, p)).toBeNull();
    expect(deckStats(cards, p)).toEqual({ completed: 3, total: 3, modernChosen: 2, done: true });
  });
  it('an answer is stored once per rev (the analytics idempotency key); a rewrite takes a fresh answer', () => {
    let p = recordAnswer({}, 'a', 'option_modern', 'r1', 1);
    expect(recordAnswer(p, 'a', 'option_1611', 'r1', 2)).toBe(p);
    p = recordAnswer(p, 'a', 'option_1611', 'r2', 3);
    expect(p.a).toEqual({ answered: 'option_1611', rev: 'r2', at: 3 });
    expect(recordCompleted(recordCompleted({}, 'a', 5), 'a', 6).a).toEqual({ completed: true, at: 5 });
  });
  it('merges two devices: completion sticks, the earlier answer stands', () => {
    const local = { a: { answered: 'option_modern' as const, rev: 'r1', at: 100 }, b: { completed: true, at: 50 } };
    const remote = { a: { answered: 'option_1611' as const, rev: 'r1', at: 90, completed: true }, c: { answered: 'option_modern' as const, rev: 'r1', at: 5 } };
    expect(mergeFalseFriendsProgress(local, remote)).toEqual({
      a: { answered: 'option_1611', rev: 'r1', at: 90, completed: true },
      b: { completed: true, at: 50 },
      c: { answered: 'option_modern', rev: 'r1', at: 5 },
    });
    expect(mergeFalseFriendsProgress(null, undefined)).toEqual({});
  });
});

describe('the licence fallback (spec §10.2)', () => {
  it('drops exactly the sentences that name a modern version, and never empties a card', () => {
    expect(stripModernVersionSentences('Bethlehem has no coast. ESV: *"in all that region"*; NIV: *"in its vicinity."* Same collision elsewhere.'))
      .toBe('Bethlehem has no coast. Same collision elsewhere.');
    expect(stripModernVersionSentences('Only the ESV reads so.')).toBe('Only the ESV reads so.');
    const named = FALSE_FRIENDS_CARDS.filter(c => /\b(ESV|NIV|CSB|NASB)\b/.test(c.explanation)).map(c => c.rank);
    expect(named).toEqual([1, 5, 7, 10, 13, 19]);
    for (const c of FALSE_FRIENDS_CARDS) expect(stripModernVersionSentences(c.explanation).length).toBeGreaterThan(0);
  });
});
