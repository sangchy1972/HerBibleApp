import { MAKEUP_MAX_DAYS, routeForNotification, slotForLog, type NotifRouteCtx } from '../notifRoute';

// Local-time helpers: the router reads the tap's clock hour and the delivery
// day in LOCAL time, so the fixtures are built with the Date constructor.
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min, 0, 0);
const TODAY = '2026-10-01';
const YESTERDAY = '2026-09-30';
const TODAY_DAY = 40;

function ctx(over: Partial<NotifRouteCtx> & { done?: Record<string, { m?: boolean; e?: boolean }> } = {}): NotifRouteCtx {
  const done = over.done ?? {};
  return {
    now: at(2026, 10, 1, 15, 32),
    deliveredAt: null,
    todayYmd: TODAY,
    todayDay: TODAY_DAY,
    isDone: (ymd, kind) => !!(kind === 'morning' ? done[ymd]?.m : done[ymd]?.e),
    hasVerse: () => true,
    ...over,
  };
}

describe('routeForNotification — the hourly verse banner follows the clock', () => {
  test("the owner's case: a 15:30 banner tapped at 15:32 opens the MORNING prayer, never the evening", () => {
    expect(routeForNotification({ slot: 'verse', fire: '15:30' }, ctx())).toEqual({ screen: 'PrayerFlow', params: { kind: 'morning' } });
  });
  test('after 18:00 it opens the evening prayer', () => {
    expect(routeForNotification({ slot: 'verse', fire: '19:30' }, ctx({ now: at(2026, 10, 1, 19, 35), done: { [TODAY]: { m: true } } })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening' } });
  });
  test('the morning already done at 15:32 → the home, not an early evening credit', () => {
    expect(routeForNotification({ slot: 'verse', fire: '15:30' }, ctx({ done: { [TODAY]: { m: true } } }))).toEqual({ screen: 'Tabs' });
  });
  test('both done in the evening → the home', () => {
    expect(routeForNotification({ slot: 'verse' }, ctx({ now: at(2026, 10, 1, 20, 0), done: { [TODAY]: { m: true, e: true } } }))).toEqual({ screen: 'Tabs' });
  });
  test('a banner delivered yesterday still follows the clock of the tap (it is a verse, not a prayer)', () => {
    expect(routeForNotification({ slot: 'verse', fire: '21:30' }, ctx({ deliveredAt: at(2026, 9, 30, 21, 30).getTime() })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'morning' } });
  });
});

describe('routeForNotification — the fixed reminders are about the day they were delivered', () => {
  test("delivered today → today's prayer, whatever the hour", () => {
    expect(routeForNotification({ slot: 'night', fire: '21:00' }, ctx({ now: at(2026, 10, 1, 21, 5), deliveredAt: at(2026, 10, 1, 21, 0).getTime() })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening' } });
    expect(routeForNotification({ slot: 'morning', fire: '08:00' }, ctx({ now: at(2026, 10, 1, 20, 0) })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'morning' } });
  });
  test("yesterday's evening reminder tapped this morning → a MAKE-UP of yesterday's evening", () => {
    expect(routeForNotification({ slot: 'night', fire: '21:00' }, ctx({ now: at(2026, 10, 1, 8, 0), deliveredAt: at(2026, 9, 30, 21, 0).getTime() })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening', day: TODAY_DAY - 1, makeupYmd: YESTERDAY } });
  });
  test('the delivery day may arrive in seconds', () => {
    expect(routeForNotification({ slot: 'night' }, ctx({ now: at(2026, 10, 1, 8, 0), deliveredAt: Math.floor(at(2026, 9, 30, 21, 0).getTime() / 1000) })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening', day: TODAY_DAY - 1, makeupYmd: YESTERDAY } });
  });
  test('without a delivery stamp, a reminder tapped BEFORE its own fire time today is yesterday\'s', () => {
    expect(routeForNotification({ slot: 'night', fire: '21:00' }, ctx({ now: at(2026, 10, 1, 8, 0) })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening', day: TODAY_DAY - 1, makeupYmd: YESTERDAY } });
    expect(routeForNotification({ slot: 'night', fire: '21:00' }, ctx({ now: at(2026, 10, 1, 21, 30) })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'evening' } });
  });
  test("that day's slot already done → the home", () => {
    expect(routeForNotification({ slot: 'night', fire: '21:00' }, ctx({ now: at(2026, 10, 1, 8, 0), done: { [YESTERDAY]: { e: true } } })))
      .toEqual({ screen: 'Tabs' });
  });
  test('older than the week → the home', () => {
    const old = at(2026, 9, 30 - MAKEUP_MAX_DAYS, 21, 0).getTime();
    expect(routeForNotification({ slot: 'night' }, ctx({ now: at(2026, 10, 1, 8, 0), deliveredAt: old }))).toEqual({ screen: 'Tabs' });
  });
  test('no verse for that day → the home', () => {
    expect(routeForNotification({ slot: 'night' }, ctx({ now: at(2026, 10, 1, 8, 0), deliveredAt: at(2026, 9, 30, 21, 0).getTime(), hasVerse: () => false })))
      .toEqual({ screen: 'Tabs' });
  });
  test('a delivery stamp from the future (clock set back) counts as today', () => {
    expect(routeForNotification({ slot: 'morning' }, ctx({ deliveredAt: at(2026, 10, 3, 8, 0).getTime() })))
      .toEqual({ screen: 'PrayerFlow', params: { kind: 'morning' } });
  });
});

describe('routeForNotification — the rest', () => {
  test('plan → tabs, unknown → null, no data → null', () => {
    expect(routeForNotification({ slot: 'plan' }, ctx())).toEqual({ screen: 'Tabs' });
    expect(routeForNotification({ slot: 'gospel' }, ctx())).toBeNull();
    expect(routeForNotification(null, ctx())).toBeNull();
    expect(routeForNotification({}, ctx())).toBeNull();
  });
  test('slotForLog keeps the BigQuery vocabulary', () => {
    expect(slotForLog('night')).toBe('evening');
    expect(slotForLog('morning')).toBe('morning');
    expect(slotForLog('verse')).toBe('verse');
    expect(slotForLog(undefined)).toBe('unknown');
  });
});
