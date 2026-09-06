// Arbitration + frequency control — spec §5 as a pure function so every rule in
// the M6 acceptance list is a unit test, not a production surprise. The cron
// builds candidates, calls `dispatch`, then persists exactly what it returns:
// winners are sent, losers are logged with their `suppressed_reason` (a
// candidate that quietly vanishes is the one nobody can debug — §1.3).
import type { Category } from './types';
import { inQuietHours, DEFER_TO_HOUR } from './schedule';

export interface Candidate {
  emailId: string;
  category: Category;
  priority: number;          // lower wins (spec §4 column "优先级")
  enqueuedAt: number;        // ms; tie-break — earlier wins
  idempotencyKey?: string;   // {user_id}:{plan_id} / {user_id}:{badge_id}
  // A per-email business suppression already evaluated by the candidate
  // builder (e.g. `already_completed_today`, `already_started_plan`).
  suppressed?: string;
  // The one exception in the trigger table: the sunset goodbye ignores the
  // consent switch (it is the notice that we are STOPPING).
  ignoresConsent?: boolean;
}

export type ConsentTri = 'granted' | 'denied' | 'pending';

export interface UserPolicyState {
  consentMarketing: ConsentTri;
  consentHabit: boolean | 'pending';
  consentBadge: boolean | 'pending';
  pausedUntil: number | null;
  sunsetState: 'active' | 'throttled' | 'suspended';
  hardBounced: boolean;
  complained: boolean;
  signedUpAt: number | null;
  sentToday: number;         // non-transactional sends, user's local day
  sentLast7d: number;
  sentLast30d: number;
  localHour: number;
}

export interface Budget {
  remaining: number;   // sends left in the ESP's daily allowance
  txReserve: number;   // non-tx never eats into the last N — welcome mail must always fit
}

export interface Verdict {
  send: Candidate[];
  suppressed: { candidate: Candidate; reason: string }[];
  deferred: { candidate: Candidate; toLocalHour: number }[];
}

export const NEW_USER_WINDOW_MS = 24 * 3_600_000;

function hasConsent(u: UserPolicyState, c: Candidate): boolean {
  if (c.ignoresConsent) return true;
  switch (c.category) {
    case 'habit': return u.consentHabit === true;
    case 'badge': return u.consentBadge === true;
    case 'content':
    case 'lifecycle': return u.consentMarketing === 'granted';
    default: return true;
  }
}

export function dispatch(
  user: UserPolicyState,
  candidates: Candidate[],
  opts: { now: number; weeklyCap: number; budget: Budget },
): Verdict {
  const v: Verdict = { send: [], suppressed: [], deferred: [] };
  const suppressAll = (list: Candidate[], reason: string) => {
    for (const c of list) v.suppressed.push({ candidate: c, reason });
  };
  let remaining = opts.budget.remaining;

  // 1. Transactional goes straight through — no arbitration, no caps, no quiet
  //    hours. Only a fully exhausted ESP allowance can hold it, and then it is
  //    logged as such so tomorrow's run retries it.
  for (const c of candidates.filter(c => c.category === 'transactional')) {
    if (c.suppressed) { v.suppressed.push({ candidate: c, reason: c.suppressed }); continue; }
    if (remaining <= 0) { v.suppressed.push({ candidate: c, reason: 'daily_budget' }); continue; }
    remaining -= 1;
    v.send.push(c);
  }

  let rest = candidates.filter(c => c.category !== 'transactional');
  if (!rest.length) return v;

  // 2. Hard blocks.
  if (user.hardBounced || user.complained || user.sunsetState === 'suspended') {
    suppressAll(rest, 'suppressed_user'); return v;
  }
  if (user.pausedUntil != null && opts.now < user.pausedUntil) {
    suppressAll(rest, 'user_paused'); return v;
  }
  // Rule 4: the first 24h belong to the welcome mail alone.
  if (user.signedUpAt != null && opts.now - user.signedUpAt < NEW_USER_WINDOW_MS) {
    suppressAll(rest, 'new_user_window'); return v;
  }

  // 3. Consent, per category.
  const consented: Candidate[] = [];
  for (const c of rest) {
    if (hasConsent(user, c)) consented.push(c);
    else v.suppressed.push({ candidate: c, reason: 'no_consent' });
  }
  rest = consented;

  // 4. Per-email business suppressions (evaluated upstream, honoured here).
  const live: Candidate[] = [];
  for (const c of rest) {
    if (c.suppressed) v.suppressed.push({ candidate: c, reason: c.suppressed });
    else live.push(c);
  }
  rest = live;
  if (!rest.length) return v;

  // 5. Quiet hours → everything waits for 07:00 local.
  if (inQuietHours(user.localHour)) {
    for (const c of rest) v.deferred.push({ candidate: c, toLocalHour: DEFER_TO_HOUR });
    return v;
  }

  // 6. Frequency caps (cross-category), then the sunset throttle.
  if (user.sentToday >= 1) { suppressAll(rest, 'frequency_cap_daily'); return v; }
  if (user.sentLast7d >= opts.weeklyCap) { suppressAll(rest, 'frequency_cap_weekly'); return v; }
  if (user.sunsetState === 'throttled' && user.sentLast30d >= 1) {
    suppressAll(rest, 'sunset_throttled'); return v;
  }
  // 7. ESP allowance: non-tx never dips into the transactional reserve.
  if (remaining - 1 < opts.budget.txReserve) { suppressAll(rest, 'daily_budget'); return v; }

  // 8. Arbitration: one winner, everyone else logged as priority_lost.
  const sorted = [...rest].sort((a, b) => a.priority - b.priority || a.enqueuedAt - b.enqueuedAt);
  v.send.push(sorted[0]);
  for (const c of sorted.slice(1)) v.suppressed.push({ candidate: c, reason: 'priority_lost' });
  return v;
}
