// The backup payload is written by every app version that ever shipped; the
// parser must read what is there and shrug at what is not.
import { parseBackupPayload, currentStreak } from '../src/backup';

function payload(keys: Record<string, unknown>): string {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(keys)) out[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return JSON.stringify(out);
}

describe('parseBackupPayload', () => {
  test('reads a realistic 1.6 payload', () => {
    const snap = parseBackupPayload(payload({
      'ui:lang:v1': 'pt',
      'auth:signed-up:v1': '1',
      'daily-verses:first-launch-date': '2026-08-30',
      'activity:dates': ['2026-09-01', '2026-09-03', '2026-09-02', '2026-09-03'],
      'plan-completion:v1': { 'overcoming-anxiety': { completedDays: [1, 2], firstStartedAt: 1_000, lastDayYmd: '2026-09-03' } },
      'achievements:v1': { 'prayer.first': { firstAwardedAt: 5_000, lastAwardedAt: 5_000 }, 'scripture.read1': { firstAwardedAt: 2_000, lastAwardedAt: 9_000 } },
      'bible:last-read': { bookSlug: 'ephesians', chapter: 3 },
      'notifications:v1': { enabled: true },
    }));
    expect(snap.locale).toBe('pt');
    expect(snap.signedUp).toBe(true);
    expect(snap.firstLaunchYmd).toBe('2026-08-30');
    expect(snap.activityDates).toEqual(['2026-09-01', '2026-09-02', '2026-09-03']);
    expect(snap.lastActiveYmd).toBe('2026-09-03');
    expect(snap.plans).toEqual([{ slug: 'overcoming-anxiety', completedDays: [1, 2], firstStartedAt: 1_000, finishedAt: null, lastDayYmd: '2026-09-03' }]);
    expect(snap.planStarted).toBe(true);
    expect(snap.badges.map(b => b.id)).toEqual(['scripture.read1', 'prayer.first']);   // by first award
    expect(snap.lastRead).toEqual({ bookSlug: 'ephesians', chapter: 3 });
    expect(snap.notificationsOn).toBe(true);
    expect(snap.hints).toEqual({});
  });

  test('1.6.2 email hints come through', () => {
    const snap = parseBackupPayload(payload({
      'email:profile:v1': { email: 'Ana@Example.com', timezone: 'America/Sao_Paulo', country: 'BR', consent: { marketing: 'granted', habit: true, badge: false, at: 123, source: 'signup_form' } },
    }));
    expect(snap.hints.email).toBe('Ana@Example.com');
    expect(snap.hints.timezone).toBe('America/Sao_Paulo');
    expect(snap.hints.consent).toMatchObject({ marketing: 'granted', habit: true, badge: false, at: 123 });
  });

  test('garbage never throws', () => {
    expect(parseBackupPayload(null).locale).toBe('en');
    expect(parseBackupPayload('not json').planStarted).toBe(false);
    const snap = parseBackupPayload(payload({ 'activity:dates': 'nope', 'plan-completion:v1': 42, 'achievements:v1': [1, 2], 'bible:last-read': { bookSlug: 7 } }));
    expect(snap.activityDates).toEqual([]);
    expect(snap.plans).toEqual([]);
    expect(snap.badges).toEqual([]);
    expect(snap.lastRead).toBeNull();
    expect(snap.signedUp).toBe(false);
  });
});

describe('currentStreak', () => {
  test('counts back from today or from yesterday', () => {
    const dates = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-05', '2026-09-06'];
    expect(currentStreak(dates, '2026-09-06')).toBe(2);
    expect(currentStreak(dates, '2026-09-07')).toBe(2);     // yesterday still alive
    expect(currentStreak(dates, '2026-09-08')).toBe(0);     // a full day missed
    expect(currentStreak(dates, '2026-09-03')).toBe(3);
    expect(currentStreak([], '2026-09-03')).toBe(0);
  });
});
