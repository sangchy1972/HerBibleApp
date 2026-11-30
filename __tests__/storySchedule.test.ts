import { daysBetweenYmd, isYmd, storyPosition, storyCaption, pickCurrentStory } from '../src/services/storySchedule';
import { STORY_CADENCE_DAYS, storySlug, isStorySlug, storyIdFromSlug, storyText } from '../src/constants/stories';

// "Her Story" cadence (owner 2026-09-19): one story every three days from the
// day the feature first ran on THIS device; the last story stays up when the
// catalogue runs out; the caption never promises a story that does not exist.

describe('ymd arithmetic', () => {
  it('counts whole local days and survives DST and year ends', () => {
    expect(daysBetweenYmd('2026-09-19', '2026-09-19')).toBe(0);
    expect(daysBetweenYmd('2026-09-19', '2026-09-22')).toBe(3);
    expect(daysBetweenYmd('2026-03-28', '2026-03-30')).toBe(2);   // spring-forward weekend in Europe
    expect(daysBetweenYmd('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetweenYmd('2026-09-22', '2026-09-19')).toBe(-3);
    expect(daysBetweenYmd('garbage', '2026-09-19')).toBe(0);
  });
  it('validates the ymd shape', () => {
    expect(isYmd('2026-09-19')).toBe(true);
    expect(isYmd('2026-9-19')).toBe(false);
    expect(isYmd(null)).toBe(false);
  });
});

describe('storyPosition', () => {
  const at = (todayYmd: string, count = 10) => storyPosition({ startYmd: '2026-09-19', todayYmd, count });
  it('is every three days', () => {
    expect(STORY_CADENCE_DAYS).toBe(3);
    expect(at('2026-09-19').current).toBe(1);
    expect(at('2026-09-21').current).toBe(1);
    expect(at('2026-09-22').current).toBe(2);
    expect(at('2026-09-28').current).toBe(4);
  });
  it('counts down to the next story', () => {
    expect(at('2026-09-19').daysLeft).toBe(3);
    expect(at('2026-09-20').daysLeft).toBe(2);
    expect(at('2026-09-21').daysLeft).toBe(1);
    expect(storyCaption(at('2026-09-21'))).toEqual({ kind: 'tomorrow' });
    expect(storyCaption(at('2026-09-19'))).toEqual({ kind: 'days', n: 3 });
  });
  it('holds the last story when the catalogue runs out, and says more are coming', () => {
    const p = storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-10-19', count: 3 });   // day 30 → n = 11
    expect(p.exhausted).toBe(true);
    expect(p.current).toBe(3);
    expect(p.unlocked).toBe(3);
    expect(storyCaption(p)).toEqual({ kind: 'moreSoon' });
    // on the LAST story the next one does not exist yet either
    const last = storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-09-25', count: 3 });
    expect(last.current).toBe(3);
    expect(last.exhausted).toBe(false);
    expect(storyCaption(last)).toEqual({ kind: 'moreSoon' });
  });
  it('a clock set back never rewinds the series; an empty catalogue is 0', () => {
    expect(storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-09-01', count: 5 }).current).toBe(1);
    expect(storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-09-19', count: 0 }).current).toBe(0);
  });
  it('a new batch moves the reader forward at once', () => {
    const before = storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-10-19', count: 3 });
    const after = storyPosition({ startYmd: '2026-09-19', todayYmd: '2026-10-19', count: 12 });
    expect(before.current).toBe(3);
    expect(after.current).toBe(11);
    expect(after.unlocked).toBe(11);
  });
  it('pickCurrentStory serves earliest unread unlocked story so returning readers never skip new batches', () => {
    const pieces = Array.from({ length: 23 }, (_, i) => ({ id: `story-${i + 1}`, n: i + 1 }));
    const read = new Set(['story-1', 'story-2', 'story-3', 'story-4', 'story-5', 'story-6']);
    expect(pickCurrentStory(pieces, id => read.has(id))?.id).toBe('story-7');

    // Once all 23 unlocked pieces are read, hold the newest unlocked one.
    const allRead = new Set(pieces.map(p => p.id));
    expect(pickCurrentStory(pieces, id => allRead.has(id))?.id).toBe('story-23');
    expect(pickCurrentStory([], () => false)).toBeNull();
  });
});

describe('slugs and text', () => {
  it('reserves the story: prefix in the plan records', () => {
    expect(storySlug('w01-01-loneliness')).toBe('story:w01-01-loneliness');
    expect(isStorySlug('story:w01-01-loneliness')).toBe(true);
    expect(isStorySlug('psalms-30-days')).toBe(false);
    expect(storyIdFromSlug('story:w01-01-loneliness')).toBe('w01-01-loneliness');
  });
  it('falls back to English, then anything', () => {
    expect(storyText({ en: 'A', fr: 'B' }, 'fr')).toBe('B');
    expect(storyText({ en: 'A', fr: 'B' }, 'de')).toBe('A');
    expect(storyText({ fr: 'B' }, 'de')).toBe('B');
    expect(storyText(undefined, 'de')).toBe('');
  });
});
