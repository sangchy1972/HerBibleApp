import {
  PRAYER_MILESTONES,
  evaluatePrayerMilestones,
  newlyUnlockedPrayerMilestones,
} from '../src/services/prayerMilestones';
import type { PrayerEntry } from '../src/services/prayerJournal';

function makePrayer(overrides: Partial<PrayerEntry> = {}): PrayerEntry {
  return {
    id: overrides.id ?? `p-${Math.random().toString(36).slice(2)}`,
    text: overrides.text ?? 'Lord, guide my steps today.',
    type: overrides.type ?? 'request',
    status: overrides.status ?? 'praying',
    source: overrides.source ?? 'journal',
    savedAt: overrides.savedAt ?? '2026-10-01T12:00:00.000Z',
    resolvedAt: overrides.resolvedAt,
  };
}

describe('prayerMilestones', () => {
  test('returns empty array when no prayers exist', () => {
    expect(evaluatePrayerMilestones([])).toEqual([]);
  });

  test('awards firstPrayer, prayers5, prayers20 at thresholds', () => {
    expect(evaluatePrayerMilestones([makePrayer()])).toEqual(['journal.firstPrayer']);

    const five = Array.from({ length: 5 }, (_, i) => makePrayer({ id: `p${i}` }));
    expect(evaluatePrayerMilestones(five)).toEqual(['journal.firstPrayer', 'journal.prayers5']);

    const twenty = Array.from({ length: 20 }, (_, i) => makePrayer({ id: `p${i}` }));
    expect(evaluatePrayerMilestones(twenty)).toEqual([
      'journal.firstPrayer',
      'journal.prayers5',
      'journal.prayers20',
    ]);
  });

  test('awards firstAnswered and answered5 for answered prayers only', () => {
    const oneAnswered = [
      makePrayer({ status: 'answered', resolvedAt: '2026-10-05' }),
      makePrayer({ status: 'entrusted', resolvedAt: '2026-10-05' }),
    ];
    expect(evaluatePrayerMilestones(oneAnswered)).toEqual([
      'journal.firstPrayer',
      'journal.firstAnswered',
    ]);

    const fiveAnswered = Array.from({ length: 5 }, (_, i) =>
      makePrayer({ id: `a${i}`, status: 'answered', resolvedAt: '2026-10-05' }),
    );
    expect(evaluatePrayerMilestones(fiveAnswered)).toEqual([
      'journal.firstPrayer',
      'journal.prayers5',
      'journal.firstAnswered',
      'journal.answered5',
    ]);
  });

  test('awards faithfulWait when a non-thanks prayer waits >=14 days before Answered or Entrusted', () => {
    const shortWait = makePrayer({
      status: 'answered',
      savedAt: '2026-10-01T12:00:00.000Z',
      resolvedAt: '2026-10-10',
    });
    expect(evaluatePrayerMilestones([shortWait])).not.toContain('journal.faithfulWait');

    const thanksWait = makePrayer({
      type: 'thanks',
      status: 'answered',
      savedAt: '2026-09-01T12:00:00.000Z',
      resolvedAt: '2026-10-15',
    });
    expect(evaluatePrayerMilestones([thanksWait])).not.toContain('journal.faithfulWait');

    const longEntrusted = makePrayer({
      status: 'entrusted',
      savedAt: '2026-10-01T12:00:00.000Z',
      resolvedAt: '2026-10-16',
    });
    expect(evaluatePrayerMilestones([longEntrusted])).toContain('journal.faithfulWait');
  });

  test('newlyUnlockedPrayerMilestones filters out seen IDs and preserves display order', () => {
    const fiveAnswered = Array.from({ length: 5 }, (_, i) =>
      makePrayer({ id: `a${i}`, status: 'answered', resolvedAt: '2026-10-05' }),
    );
    const seen = new Set(['journal.firstPrayer', 'journal.firstAnswered']);
    const unlocked = newlyUnlockedPrayerMilestones(fiveAnswered, seen);
    expect(unlocked.map(m => m.id)).toEqual(['journal.prayers5', 'journal.answered5']);
    expect(PRAYER_MILESTONES).toHaveLength(6);
  });
});
