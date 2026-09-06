// M6 acceptance (HANDOFF.md §10) as unit tests: 3 same-day candidates → 1 sent
// + losers logged; the week's cap; quiet hours defer to 07:00; already-read
// suppresses habit; transactional bypasses everything except a dead budget.
import { dispatch, type Candidate, type UserPolicyState, NEW_USER_WINDOW_MS } from '../src/policy';
import { localParts, inQuietHours, nextLocalHour, ymdAddDays, daysBetweenYmd, isValidTimeZone } from '../src/schedule';

const NOW = Date.UTC(2026, 8, 5, 15, 0, 0);   // 2026-09-05 15:00Z

function user(over: Partial<UserPolicyState> = {}): UserPolicyState {
  return {
    consentMarketing: 'granted', consentHabit: true, consentBadge: true,
    pausedUntil: null, sunsetState: 'active', hardBounced: false, complained: false,
    signedUpAt: NOW - 30 * 86_400_000, sentToday: 0, sentLast7d: 0, sentLast30d: 0, localHour: 10,
    ...over,
  };
}
function c(emailId: string, category: Candidate['category'], priority: number, over: Partial<Candidate> = {}): Candidate {
  return { emailId, category, priority, enqueuedAt: NOW, ...over };
}
const OPTS = { now: NOW, weeklyCap: 2, budget: { remaining: 300, txReserve: 100 } };
const reasons = (v: ReturnType<typeof dispatch>) => v.suppressed.map(s => `${s.candidate.emailId}:${s.reason}`).sort();

describe('dispatch — arbitration and caps', () => {
  test('three same-day candidates: the lowest priority number wins, others priority_lost', () => {
    const v = dispatch(user(), [
      c('habit_daily_plan', 'habit', 5),
      c('badge_a_earned', 'badge', 6),
      c('habit_streak_risk', 'habit', 4),
    ], OPTS);
    expect(v.send.map(s => s.emailId)).toEqual(['habit_streak_risk']);
    expect(reasons(v)).toEqual(['badge_a_earned:priority_lost', 'habit_daily_plan:priority_lost']);
  });

  test('equal priority → the earlier-enqueued candidate wins', () => {
    const v = dispatch(user(), [
      c('habit_plan_stalled', 'habit', 6, { enqueuedAt: NOW - 1000 }),
      c('badge_a_earned', 'badge', 6, { enqueuedAt: NOW - 5000 }),
    ], OPTS);
    expect(v.send[0].emailId).toBe('badge_a_earned');
  });

  test('one non-transactional per local day', () => {
    const v = dispatch(user({ sentToday: 1 }), [c('habit_daily_plan', 'habit', 5)], OPTS);
    expect(v.send).toEqual([]);
    expect(reasons(v)).toEqual(['habit_daily_plan:frequency_cap_daily']);
  });

  test('the weekly cap blocks the third send when WEEKLY_CAP is 2', () => {
    const v = dispatch(user({ sentLast7d: 2 }), [c('content_weekly_devotional', 'content', 8)], OPTS);
    expect(reasons(v)).toEqual(['content_weekly_devotional:frequency_cap_weekly']);
  });

  test('transactional ignores caps, quiet hours and consent', () => {
    const v = dispatch(
      user({ sentToday: 1, sentLast7d: 5, localHour: 23, consentMarketing: 'pending', consentHabit: 'pending' }),
      [c('tx_welcome_1', 'transactional', 2), c('habit_daily_plan', 'habit', 5)],
      OPTS,
    );
    expect(v.send.map(s => s.emailId)).toEqual(['tx_welcome_1']);
  });

  test('quiet hours defer non-transactional mail to 07:00 local', () => {
    const v = dispatch(user({ localHour: 23 }), [c('habit_streak_risk', 'habit', 4)], OPTS);
    expect(v.send).toEqual([]);
    expect(v.deferred).toEqual([{ candidate: expect.objectContaining({ emailId: 'habit_streak_risk' }), toLocalHour: 7 }]);
  });

  test('"already read today" suppresses the habit mail with its own reason', () => {
    const v = dispatch(user(), [c('habit_daily_plan', 'habit', 5, { suppressed: 'already_completed_today' })], OPTS);
    expect(reasons(v)).toEqual(['habit_daily_plan:already_completed_today']);
  });
});

describe('dispatch — consent, hard blocks, sunset, budget', () => {
  test('strict-region pending consent: only transactional gets through', () => {
    const v = dispatch(
      user({ consentMarketing: 'pending', consentHabit: 'pending', consentBadge: 'pending' }),
      [c('tx_welcome_2', 'transactional', 3), c('habit_daily_plan', 'habit', 5), c('badge_a_earned', 'badge', 6), c('winback_d7', 'lifecycle', 9)],
      OPTS,
    );
    expect(v.send.map(s => s.emailId)).toEqual(['tx_welcome_2']);
    expect(reasons(v)).toEqual(['badge_a_earned:no_consent', 'habit_daily_plan:no_consent', 'winback_d7:no_consent']);
  });

  test('the sunset goodbye ignores the marketing switch but not suspension', () => {
    const ok = dispatch(user({ consentMarketing: 'denied', sunsetState: 'throttled' }),
      [c('winback_d90_sunset', 'lifecycle', 9, { ignoresConsent: true })], OPTS);
    expect(ok.send.map(s => s.emailId)).toEqual(['winback_d90_sunset']);
    const no = dispatch(user({ sunsetState: 'suspended' }),
      [c('winback_d90_sunset', 'lifecycle', 9, { ignoresConsent: true })], OPTS);
    expect(reasons(no)).toEqual(['winback_d90_sunset:suppressed_user']);
  });

  test('complaint / hard bounce / pause stop everything non-transactional', () => {
    expect(reasons(dispatch(user({ complained: true }), [c('habit_daily_plan', 'habit', 5)], OPTS))).toEqual(['habit_daily_plan:suppressed_user']);
    expect(reasons(dispatch(user({ hardBounced: true }), [c('habit_daily_plan', 'habit', 5)], OPTS))).toEqual(['habit_daily_plan:suppressed_user']);
    expect(reasons(dispatch(user({ pausedUntil: NOW + 86_400_000 }), [c('habit_daily_plan', 'habit', 5)], OPTS))).toEqual(['habit_daily_plan:user_paused']);
    const expired = dispatch(user({ pausedUntil: NOW - 1 }), [c('habit_daily_plan', 'habit', 5)], OPTS);
    expect(expired.send).toHaveLength(1);
  });

  test('the first 24 hours belong to the welcome mail alone', () => {
    const fresh = user({ signedUpAt: NOW - NEW_USER_WINDOW_MS + 60_000 });
    const v = dispatch(fresh, [c('tx_welcome_1', 'transactional', 2), c('badge_a_earned', 'badge', 6)], OPTS);
    expect(v.send.map(s => s.emailId)).toEqual(['tx_welcome_1']);
    expect(reasons(v)).toEqual(['badge_a_earned:new_user_window']);
    const later = dispatch(user({ signedUpAt: NOW - NEW_USER_WINDOW_MS - 1 }), [c('badge_a_earned', 'badge', 6)], OPTS);
    expect(later.send).toHaveLength(1);
  });

  test('throttled sunset state allows one marketing mail a month', () => {
    expect(reasons(dispatch(user({ sunsetState: 'throttled', sentLast30d: 1 }), [c('winback_d30', 'lifecycle', 9)], OPTS)))
      .toEqual(['winback_d30:sunset_throttled']);
    expect(dispatch(user({ sunsetState: 'throttled', sentLast30d: 0 }), [c('winback_d30', 'lifecycle', 9)], OPTS).send).toHaveLength(1);
  });

  test('the ESP allowance keeps a transactional reserve; an empty allowance holds even welcome mail', () => {
    const low = { ...OPTS, budget: { remaining: 100, txReserve: 100 } };
    const v = dispatch(user(), [c('tx_welcome_3', 'transactional', 3), c('habit_daily_plan', 'habit', 5)], low);
    expect(v.send.map(s => s.emailId)).toEqual(['tx_welcome_3']);
    expect(reasons(v)).toEqual(['habit_daily_plan:daily_budget']);
    const empty = dispatch(user(), [c('tx_welcome_1', 'transactional', 2)], { ...OPTS, budget: { remaining: 0, txReserve: 100 } });
    expect(reasons(empty)).toEqual(['tx_welcome_1:daily_budget']);
  });
});

describe('schedule — local time', () => {
  test('localParts follows the zone', () => {
    const at = new Date(Date.UTC(2026, 8, 5, 23, 30));          // 23:30Z
    expect(localParts(at, 'America/Sao_Paulo')).toEqual({ ymd: '2026-09-05', hour: 20, minute: 30, weekday: 6 });
    expect(localParts(at, 'Asia/Taipei')).toEqual({ ymd: '2026-09-06', hour: 7, minute: 30, weekday: 0 });
    expect(localParts(at, 'Europe/Berlin').hour).toBe(1);
  });
  test('an invalid zone degrades to UTC instead of throwing', () => {
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(localParts(new Date(Date.UTC(2026, 0, 1, 12)), 'Mars/Olympus')).toMatchObject({ hour: 12, ymd: '2026-01-01' });
    expect(localParts(new Date(Date.UTC(2026, 0, 1, 12)), null).hour).toBe(12);
  });
  test('quiet hours are 22:00–05:59 local', () => {
    expect(inQuietHours(22)).toBe(true);
    expect(inQuietHours(3)).toBe(true);
    expect(inQuietHours(5)).toBe(true);
    expect(inQuietHours(6)).toBe(false);
    expect(inQuietHours(21)).toBe(false);
  });
  test('a 23:00 trigger is deferred to 07:00 the next local morning', () => {
    const at = new Date(Date.UTC(2026, 8, 6, 2, 10));           // 23:10 in São Paulo (UTC-3)
    const next = nextLocalHour(at, 'America/Sao_Paulo', 7);
    expect(localParts(next, 'America/Sao_Paulo')).toMatchObject({ ymd: '2026-09-06', hour: 7, minute: 0 });
    expect(next.getTime()).toBeGreaterThan(at.getTime());
  });
  test('calendar-day arithmetic', () => {
    expect(ymdAddDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(ymdAddDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetweenYmd('2026-09-01', '2026-09-05')).toBe(4);
  });
});
