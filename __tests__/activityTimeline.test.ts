// The Activity timeline: grouped by local day, newest first, the flame only
// when both prayers landed, and nothing invented for dateless plan days.
import { buildActivityTimeline, latestActivity, ymdOf } from '../src/state/activityTimeline';

const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h, 0, 0).getTime();
const iso = (y: number, m: number, d: number, h: number) => new Date(at(y, m, d, h)).toISOString();

const input = {
  prayers: {
    '2026-09-05': { m: true, e: true, mAt: iso(2026, 9, 5, 7), eAt: iso(2026, 9, 5, 21) },
    '2026-09-04': { m: true, e: false },
  },
  moods: { '2026-09-05': { mood: 'calm', note: '  ', at: at(2026, 9, 5, 8) } },
  dailyChapters: { '2026-09-05': ['genesis:1', 'genesis:2'] },
  dailyCounts: { '2026-09-05': 2, '2026-09-03': 1 },
  plans: { 'overcoming-anxiety': { completedDays: [1, 2], dayDates: { 2: '2026-09-04' }, finishedAt: at(2026, 9, 5, 22) } },
  quizDays: [{ ymd: '2026-09-04', sets: 1, questions: 5, firstPassWrong: 1 }, { ymd: '2026-09-02', sets: 0, questions: 0, firstPassWrong: 0 }],
  journey: [{ id: 'b1', kind: 'badge' as const, at: at(2026, 9, 5, 9), badgeId: 'faithful30', count: 1 }],
};

describe('buildActivityTimeline', () => {
  const days = buildActivityTimeline(input);

  test('days are newest first and each day holds only its own events', () => {
    expect(days.map(d => d.ymd)).toEqual(['2026-09-05', '2026-09-04', '2026-09-03']);
    // 22:00 finish, 21:00 flame + evening prayer, dateless chapters anchor at noon, then 09:00 badge, 08:00 mood, 07:00 prayer.
    expect(days[0].items.map(i => i.kind)).toEqual(['planFinished', 'flame', 'prayer', 'chapters', 'journey', 'mood', 'prayer']);
  });

  test('the flame lights only when both prayers are done, and takes the later prayer\'s time', () => {
    const d5 = days[0].items;
    const flame = d5.find(i => i.kind === 'flame')!;
    expect(flame.at).toBe(at(2026, 9, 5, 21) + 1);
    expect(days[1].items.some(i => i.kind === 'flame')).toBe(false);
    expect(days[1].items.filter(i => i.kind === 'prayer')).toHaveLength(1);
  });

  test('chapters carry names when the day recorded them and only a count otherwise', () => {
    const c5 = days[0].items.find(i => i.kind === 'chapters');
    expect(c5).toMatchObject({ count: 2, chapters: ['genesis:1', 'genesis:2'] });
    const c3 = days[2].items.find(i => i.kind === 'chapters');
    expect(c3).toMatchObject({ count: 1, chapters: [] });
  });

  test('a plan day without a recorded date is left out; the finish keeps its timestamp', () => {
    expect(days[1].items.find(i => i.kind === 'planDay')).toMatchObject({ slug: 'overcoming-anxiety', day: 2 });
    expect(days.flatMap(d => d.items).filter(i => i.kind === 'planDay')).toHaveLength(1);
    expect(days[0].items[0]).toMatchObject({ kind: 'planFinished', timed: true });
  });

  test('a blank mood note is dropped; an empty quiz day never shows', () => {
    expect(days[0].items.find(i => i.kind === 'mood')).toMatchObject({ mood: 'calm', note: undefined, timed: true });
    expect(days.some(d => d.ymd === '2026-09-02')).toBe(false);
    expect(days[1].items.find(i => i.kind === 'quiz')).toMatchObject({ right: 4, questions: 5 });
  });

  test('latestActivity walks days in order and stops at n', () => {
    expect(latestActivity(days, 3).map(i => i.kind)).toEqual(['planFinished', 'flame', 'prayer']);
    expect(latestActivity([], 3)).toEqual([]);
  });

  test('garbage in, nothing out', () => {
    const empty = buildActivityTimeline({ prayers: { 'nope': { m: true, e: true } }, moods: {}, dailyChapters: {}, dailyCounts: {}, plans: {}, quizDays: [], journey: [] });
    expect(empty).toEqual([]);
    expect(ymdOf(at(2026, 1, 2, 3))).toBe('2026-01-02');
  });
});

describe('Her Story rows (dev-guide §11d)', () => {
  it('a finished story is ONE row — its finish — never a day-1 row as well', () => {
    const at = Date.UTC(2026, 8, 20, 12);
    const days = buildActivityTimeline({
      prayers: {}, moods: {}, dailyChapters: {}, dailyCounts: {}, quizDays: [], journey: [],
      plans: { 'story:w01-01-loneliness': { completedDays: [1], dayDates: { 1: '2026-09-20' }, finishedAt: at } },
    });
    const items = days.flatMap(d => d.items);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'planFinished', slug: 'story:w01-01-loneliness', at, timed: true });
  });
  it('an unfinished story record (impossible today, but a future field) adds nothing', () => {
    const days = buildActivityTimeline({
      prayers: {}, moods: {}, dailyChapters: {}, dailyCounts: {}, quizDays: [], journey: [],
      plans: { 'story:w01-02-prayer': { completedDays: [], dayDates: {} } },
    });
    expect(days.flatMap(d => d.items)).toHaveLength(0);
  });
});
