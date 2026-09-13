import { dayNumber, pickSequential, MAX_BROKEN_SKIPS } from '../backgroundPick';

const LIST = ['a', 'b', 'c', 'd', 'e'];

describe('backgroundPick', () => {
  it('walks the list one file per calendar day and wraps', () => {
    const base = dayNumber('2026-09-12');
    expect(base % LIST.length).toBe(pickSequential(LIST, '2026-09-12') === LIST[base % LIST.length] ? base % LIST.length : -1);
    expect(pickSequential(LIST, '2026-09-13')).toBe(LIST[(base + 1) % LIST.length]);
    expect(pickSequential(LIST, '2026-09-17')).toBe(pickSequential(LIST, '2026-09-12'));
  });

  it('returns null for an empty list', () => {
    expect(pickSequential([], '2026-09-12')).toBeNull();
  });

  it('steps past a dead file to the next one in rotation', () => {
    const today = pickSequential(LIST, '2026-09-12')!;
    const next = LIST[(LIST.indexOf(today) + 1) % LIST.length];
    expect(pickSequential(LIST, '2026-09-12', fn => fn === today)).toBe(next);
  });

  it('gives up after MAX_BROKEN_SKIPS so a dead network cannot storm the CDN', () => {
    expect(pickSequential(LIST, '2026-09-12', () => true)).toBeNull();
    // exactly MAX_BROKEN_SKIPS dead files in a row → the one after them
    const start = LIST.indexOf(pickSequential(LIST, '2026-09-12')!);
    const dead = new Set(Array.from({ length: MAX_BROKEN_SKIPS }, (_, i) => LIST[(start + i) % LIST.length]));
    expect(pickSequential(LIST, '2026-09-12', fn => dead.has(fn))).toBe(LIST[(start + MAX_BROKEN_SKIPS) % LIST.length]);
  });

  it('is the same rotation the live manifest showed on 2026-09-12 (morning index 0, evening index 2)', () => {
    const d = dayNumber('2026-09-12');
    expect(d % 31).toBe(0);
    expect(d % 42).toBe(2);
    // and the two dead morning photos sit at indexes 1 and 9 → 2026-09-13 and 2026-09-21
    expect(dayNumber('2026-09-13') % 31).toBe(1);
    expect(dayNumber('2026-09-21') % 31).toBe(9);
  });
});
