import { findMakeupTarget, ymdMinusDays, skipKey, sanitizeMissedPrayer } from '../src/services/missedPrayer';
import type { DayRecord } from '../src/state/PrayerContext';

const recs = (map: Record<string, DayRecord>) => (ymd: string) => map[ymd] ?? { m: false, e: false };
const TODAY = '2026-09-24';

describe('missed-prayer target (owner 2026-09-24)', () => {
  it('offers the missing half of a day that has exactly one prayer done', () => {
    expect(findMakeupTarget(recs({ '2026-09-21': { m: false, e: true } }), TODAY, {}))
      .toEqual({ ymd: '2026-09-21', kind: 'morning', daysAgo: 3 });
    expect(findMakeupTarget(recs({ '2026-09-23': { m: true, e: false } }), TODAY, {}))
      .toEqual({ ymd: '2026-09-23', kind: 'evening', daysAgo: 1 });
  });

  it('never offers a day with neither prayer, nor a complete day, nor anything older than three days', () => {
    expect(findMakeupTarget(recs({ '2026-09-22': { m: false, e: false } }), TODAY, {})).toBeNull();
    expect(findMakeupTarget(recs({ '2026-09-22': { m: true, e: true } }), TODAY, {})).toBeNull();
    expect(findMakeupTarget(recs({ '2026-09-20': { m: true, e: false } }), TODAY, {})).toBeNull();
  });

  it('prefers the most recent qualifying day and skips one she confirmed leaving', () => {
    const r = recs({ '2026-09-21': { m: false, e: true }, '2026-09-23': { m: true, e: false } });
    expect(findMakeupTarget(r, TODAY, {})?.ymd).toBe('2026-09-23');
    const skipped = { [skipKey({ ymd: '2026-09-23', kind: 'evening' })]: 1 };
    expect(findMakeupTarget(r, TODAY, skipped)?.ymd).toBe('2026-09-21');
  });

  it('date arithmetic crosses month and year boundaries', () => {
    expect(ymdMinusDays('2026-10-01', 1)).toBe('2026-09-30');
    expect(ymdMinusDays('2027-01-01', 3)).toBe('2026-12-29');
  });

  it('tolerates a malformed persisted blob', () => {
    expect(sanitizeMissedPrayer(null)).toEqual({ lastShownYmd: '', skipped: {} });
    expect(sanitizeMissedPrayer({ lastShownYmd: 3, skipped: { a: 1, b: 'x' } })).toEqual({ lastShownYmd: '', skipped: { a: 1 } });
  });
});
