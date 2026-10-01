import { buildActivityTimeline, type TimelineInput } from '../activityTimeline';

const base: TimelineInput = { prayers: {}, moods: {}, dailyChapters: {}, dailyCounts: {}, plans: {}, quizDays: [], journey: [] };
// Local ISO stamps — the timeline compares the completion's LOCAL day with
// the record's day, so the fixtures avoid the Z suffix on purpose.
const local = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min, 0, 0).toISOString();

describe('buildActivityTimeline — a prayer credited to an earlier day is a make-up', () => {
  test("yesterday's evening done today reads as a make-up under yesterday", () => {
    const days = buildActivityTimeline({
      ...base,
      prayers: {
        '2026-09-29': { m: false, e: true, eAt: local(2026, 10, 1, 15, 32) },
        '2026-10-01': { m: true, e: false, mAt: local(2026, 10, 1, 15, 33) },
      },
    });
    const sep29 = days.find(d => d.ymd === '2026-09-29');
    const oct1 = days.find(d => d.ymd === '2026-10-01');
    expect(sep29?.items.map(i => i.kind)).toEqual(['prayer']);
    expect(sep29?.items[0]).toMatchObject({ kind: 'prayer', slot: 'evening', timed: true, madeUp: true });
    expect(oct1?.items.map(i => i.kind)).toEqual(['prayer']);     // half a day: no flame
    expect(oct1?.items[0]).toMatchObject({ kind: 'prayer', slot: 'morning', madeUp: false });
  });
  test('a same-day completion is not a make-up, and an untimed one never is', () => {
    const days = buildActivityTimeline({
      ...base,
      prayers: {
        '2026-10-01': { m: true, e: true, mAt: local(2026, 10, 1, 8, 5), eAt: local(2026, 10, 1, 21, 10) },
        '2026-09-28': { m: true, e: false },
      },
    });
    const oct1 = days.find(d => d.ymd === '2026-10-01');
    expect(oct1?.items.filter(i => i.kind === 'prayer').every(i => i.kind === 'prayer' && i.madeUp === false)).toBe(true);
    expect(oct1?.items.some(i => i.kind === 'flame')).toBe(true);
    const sep28 = days.find(d => d.ymd === '2026-09-28');
    expect(sep28?.items[0]).toMatchObject({ kind: 'prayer', timed: false, madeUp: false });
  });
});
