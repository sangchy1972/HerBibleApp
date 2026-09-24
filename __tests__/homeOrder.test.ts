import { plansBeforeGospel, latestYmd, carriedLastDone } from '../src/services/homeOrder';

// The home tab's two structured reading entries follow the reader: plans
// first when they are what she actually reads (dev-guide, home section order).
describe('homeOrder', () => {
  it('keeps the default order (Gospel & Psalm first) with nothing in progress', () => {
    expect(plansBeforeGospel({ latestPlanYmd: null, latestGospelYmd: null, gospelTouched: false })).toBe(false);
    expect(plansBeforeGospel({ latestPlanYmd: null, latestGospelYmd: '2026-09-20', gospelTouched: true })).toBe(false);
  });

  it('puts her plans first when she has never opened the 89-day plan', () => {
    expect(plansBeforeGospel({ latestPlanYmd: '2026-09-22', latestGospelYmd: null, gospelTouched: false })).toBe(true);
    expect(plansBeforeGospel({ latestPlanYmd: '', latestGospelYmd: null, gospelTouched: false })).toBe(true);   // dateless old record still counts
  });

  it('lets the more recently used one lead, ties keeping the default', () => {
    expect(plansBeforeGospel({ latestPlanYmd: '2026-09-23', latestGospelYmd: '2026-09-20', gospelTouched: true })).toBe(true);
    expect(plansBeforeGospel({ latestPlanYmd: '2026-09-19', latestGospelYmd: '2026-09-20', gospelTouched: true })).toBe(false);
    expect(plansBeforeGospel({ latestPlanYmd: '2026-09-20', latestGospelYmd: '2026-09-20', gospelTouched: true })).toBe(false);
    expect(plansBeforeGospel({ latestPlanYmd: '', latestGospelYmd: '2026-09-20', gospelTouched: true })).toBe(false);
  });

  it('a slot keeps its last reading across the day rollover (gospel yesterday, plan a week ago → gospel first)', () => {
    const readYesterday = { day: 12, completedYmd: '2026-09-23' };
    const rolled = { day: 13, completedYmd: null, lastDoneYmd: carriedLastDone(readYesterday) };
    expect(carriedLastDone(readYesterday)).toBe('2026-09-23');
    expect(carriedLastDone(rolled)).toBe('2026-09-23');                          // the morning after, before she reads
    expect(carriedLastDone({ completedYmd: '2026-09-24', lastDoneYmd: '2026-09-23' })).toBe('2026-09-24');
    expect(carriedLastDone({ completedYmd: null })).toBeNull();                     // never read
    expect(plansBeforeGospel({ latestPlanYmd: '2026-09-16', latestGospelYmd: carriedLastDone(rolled), gospelTouched: true })).toBe(false);
  });

  it('finds the newest date and ignores blanks', () => {
    expect(latestYmd(['2026-09-01', null, '', '2026-09-23', undefined, '2026-08-30'])).toBe('2026-09-23');
    expect(latestYmd([null, ''])).toBeNull();
  });
});
