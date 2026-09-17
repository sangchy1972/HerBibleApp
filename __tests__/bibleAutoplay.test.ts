// Narration autoplay + sleep timer rules (user request 2026-09-16). The
// chapter-end decision is the one place continuous playback, the sleep
// deadline and the end of the Bible meet, so it is pinned here.

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  decideAtChapterEnd, nextChapterPos, sleepMinutesLeft, sleepDeadlinePassed, loadAutoplayMode, saveAutoplayMode,
  DEFAULT_AUTOPLAY_MODE, SLEEP_STEPS_MIN,
} from '../src/services/bibleAutoplay';

const BOOKS = [
  { slug: 'genesis', chapters: 50 },
  { slug: 'exodus', chapters: 40 },
  { slug: 'revelation-of-john', chapters: 22 },
];

describe('nextChapterPos', () => {
  it('steps inside a book', () => {
    expect(nextChapterPos(BOOKS, { bookSlug: 'genesis', chapter: 3 })).toEqual({ bookSlug: 'genesis', chapter: 4 });
  });
  it('crosses into the next book at the last chapter', () => {
    expect(nextChapterPos(BOOKS, { bookSlug: 'genesis', chapter: 50 })).toEqual({ bookSlug: 'exodus', chapter: 1 });
  });
  it('is null at the end of the Bible and for an unknown book', () => {
    expect(nextChapterPos(BOOKS, { bookSlug: 'revelation-of-john', chapter: 22 })).toBeNull();
    expect(nextChapterPos(BOOKS, { bookSlug: 'nope', chapter: 1 })).toBeNull();
    expect(nextChapterPos([], { bookSlug: 'genesis', chapter: 1 })).toBeNull();
  });
});

describe('decideAtChapterEnd', () => {
  const now = 1_000_000;
  it('off: the chapter simply ends', () => {
    expect(decideAtChapterEnd({ mode: 'off', sleepUntil: null, now, hasNext: true })).toBe('none');
  });
  it('repeat: loops from the chapter end (iOS runs the loop in JS; Android never gets here)', () => {
    expect(decideAtChapterEnd({ mode: 'repeat', sleepUntil: null, now, hasNext: true })).toBe('repeat');
    expect(decideAtChapterEnd({ mode: 'repeat', sleepUntil: now + 60_000, now, hasNext: false })).toBe('repeat');
  });
  it('repeat: stops once the sleep deadline has passed', () => {
    expect(decideAtChapterEnd({ mode: 'repeat', sleepUntil: now - 1, now, hasNext: true })).toBe('stop');
  });
  it('next: advances while a next chapter exists', () => {
    expect(decideAtChapterEnd({ mode: 'next', sleepUntil: null, now, hasNext: true })).toBe('advance');
    expect(decideAtChapterEnd({ mode: 'next', sleepUntil: now + 60_000, now, hasNext: true })).toBe('advance');
  });
  it('next: stops at Revelation 22', () => {
    expect(decideAtChapterEnd({ mode: 'next', sleepUntil: null, now, hasNext: false })).toBe('stop');
  });
  it('next: stops once the sleep deadline has passed, even with chapters left', () => {
    expect(decideAtChapterEnd({ mode: 'next', sleepUntil: now, now, hasNext: true })).toBe('stop');
    expect(decideAtChapterEnd({ mode: 'next', sleepUntil: now - 1, now, hasNext: true })).toBe('stop');
  });
});

describe('sleep timer', () => {
  it('offers 10 to 60 minutes in 10-minute steps', () => {
    expect([...SLEEP_STEPS_MIN]).toEqual([10, 20, 30, 40, 50, 60]);
  });
  it('knows when the deadline has passed', () => {
    expect(sleepDeadlinePassed(null, 10)).toBe(false);
    expect(sleepDeadlinePassed(11, 10)).toBe(false);
    expect(sleepDeadlinePassed(10, 10)).toBe(true);
  });
  it('counts whole minutes left, rounded up, never below zero', () => {
    const now = 5_000_000;
    expect(sleepMinutesLeft(null, now)).toBeNull();
    expect(sleepMinutesLeft(now + 10 * 60_000, now)).toBe(10);
    expect(sleepMinutesLeft(now + 9 * 60_000 + 1, now)).toBe(10);
    expect(sleepMinutesLeft(now + 1, now)).toBe(1);
    expect(sleepMinutesLeft(now - 5_000, now)).toBe(0);
  });
});

describe('persisted mode', () => {
  const store = (AsyncStorage as unknown as { __store: Map<string, string> }).__store;
  beforeEach(() => store.clear());

  it('defaults to continuous playback', async () => {
    expect(DEFAULT_AUTOPLAY_MODE).toBe('next');
    await expect(loadAutoplayMode()).resolves.toBe('next');
  });
  it('round-trips a choice and refuses garbage', async () => {
    saveAutoplayMode('repeat');
    await Promise.resolve();
    await expect(loadAutoplayMode()).resolves.toBe('repeat');
    store.set('bible:autoplay:v1', 'shuffle');
    await expect(loadAutoplayMode()).resolves.toBe('next');
  });
});
