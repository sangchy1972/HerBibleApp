// The scheduled run (every 5 minutes, small batches — Workers free plan gives
// 10 ms CPU per invocation, so no run may do much):
//   1. read the day's ESP allowance
//   2. incremental Firestore scan: backup docs whose updatedAt passed the
//      cursor → upsert profiles (+ the immediate welcome mail for new readers)
//   3. the 09:00-local slot: welcome #2 / #3 for readers whose clock just
//      reached nine
//   4. the devotional window (Wednesday 12:00 → Thursday 20:59 local): this
//      week's issue for every consented reader, once
// Everything decided is written to email_send_log — sent, suppressed or
// errored — so "why didn't she get it" is always answerable.
import { parseBackupPayload } from './backup';
import { sendViaBrevo } from './brevo';
import { buildDevotionalJobs, buildWelcomeJobs, devotionalDaySuffix, devotionalKeySuffix, type EmailJob } from './candidates';
import { DEVOTIONAL_EMAIL_ID, inDevotionalWindow } from './devotionals';
import { getAccessToken, lookupAuthUser, parseServiceAccount, queryBackupsSince, firstNameFrom } from './firestore';
import { dispatch, type UserPolicyState } from './policy';
import { renderEmail } from './render';
import { isValidTimeZone, localParts } from './schedule';
import { newId, type ProfileRow, type Store } from './store';
import type { Env, Locale } from './types';

export interface RunReport {
  scanned: number;
  created: number;
  sent: number;
  suppressed: number;
  errors: string[];
  budgetRemaining: number;
}

const DAY = 86_400_000;
export const STRICT_CONSENT_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'CH', 'NO', 'IS', 'LI', 'CA', 'BR',
]);

export function utcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function ymdToMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function policyState(p: ProfileRow, counts: { today: number; last7d: number; last30d: number }, localHour: number): UserPolicyState {
  return {
    consentMarketing: p.consent_marketing,
    consentHabit: p.consent_habit === 'true' ? true : p.consent_habit === 'false' ? false : 'pending',
    consentBadge: p.consent_badge === 'true' ? true : p.consent_badge === 'false' ? false : 'pending',
    pausedUntil: p.paused_until,
    sunsetState: p.sunset_state,
    hardBounced: !!p.hard_bounced,
    complained: !!p.complained,
    signedUpAt: p.signed_up_at,
    sentToday: counts.today, sentLast7d: counts.last7d, sentLast30d: counts.last30d,
    localHour,
  };
}

export interface CronDeps {
  fetchImpl?: typeof fetch;
  now?: number;
}

export async function runScheduled(env: Env, store: Store, deps: CronDeps = {}): Promise<RunReport> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now();
  const report: RunReport = { scanned: 0, created: 0, sent: 0, suppressed: 0, errors: [], budgetRemaining: 0 };

  // Deployed before its secrets exist: say so once per run and touch nothing.
  if (!env.BREVO_API_KEY || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    report.errors.push('not_configured: BREVO_API_KEY / FIREBASE_SERVICE_ACCOUNT_JSON missing — `wrangler secret put` both');
    return report;
  }

  // Launch gate: while SEND_ALLOWLIST names addresses, every other reader is
  // left untouched — no send, no log row — so the welcome series catches up
  // at the next 09:00 slot once the gate is lifted.
  const allowlist = new Set((env.SEND_ALLOWLIST ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));

  const dailyBudget = Number(env.DAILY_SEND_BUDGET || 300);
  const txReserve = Math.min(100, Math.floor(dailyBudget / 3));
  let remaining = dailyBudget - (await store.budgetSent(utcYmd(now)));
  let sendsLeftThisRun = Number(env.MAX_SENDS_PER_RUN || 10);

  const sendJobs = async (profile: ProfileRow, jobs: EmailJob[]): Promise<void> => {
    if (!jobs.length) return;
    if (allowlist.size && !allowlist.has(profile.email.toLowerCase())) return;
    const local = localParts(new Date(now), profile.timezone);
    const counts = await store.sendCounts(profile.user_id, local.ymd, now);
    const verdict = dispatch(policyState(profile, counts, local.hour), jobs, {
      now, weeklyCap: Number(env.WEEKLY_CAP || 2), budget: { remaining, txReserve },
    });
    for (const { candidate, reason } of verdict.suppressed) {
      const job = candidate as EmailJob;
      await store.logSend({
        id: newId(), user_id: profile.user_id, email_id: job.emailId, locale: profile.locale, subject_variant: null,
        category: job.category, scheduled_at: now, sent_at: null, esp_message_id: null, status: 'suppressed',
        suppressed_reason: reason, idempotency_key: job.suppressKey ?? job.idempotencyKey ?? null, local_ymd: local.ymd,
      });
      report.suppressed++;
    }
    // Deferred candidates are simply re-evaluated by a later run (the slot
    // logic re-creates them); nothing to persist for the welcome series.
    for (const c of verdict.send) {
      const job = c as EmailJob;
      if (sendsLeftThisRun <= 0) break;
      const rendered = renderEmail({
        emailId: job.emailId, locale: profile.locale as Locale, userId: profile.user_id,
        vars: job.vars, links: job.links, assetBase: env.ASSET_BASE, now: new Date(now),
      });
      if (rendered.ok === false) {
        await store.logSend({
          id: newId(), user_id: profile.user_id, email_id: job.emailId, locale: profile.locale, subject_variant: null,
          category: job.category, scheduled_at: now, sent_at: null, esp_message_id: null, status: 'suppressed',
          suppressed_reason: `${rendered.reason}:${rendered.missing.join('|')}`, idempotency_key: job.suppressKey ?? job.idempotencyKey ?? null, local_ymd: local.ymd,
        });
        report.suppressed++;
        continue;
      }
      try {
        const { messageId } = await sendViaBrevo(env.BREVO_API_KEY, {
          toEmail: profile.email, toName: profile.first_name ?? undefined,
          fromName: rendered.fromName, fromEmail: env.FROM_ADDRESS, replyTo: env.REPLY_TO,
          subject: rendered.subject, html: rendered.html, text: rendered.text,
          headers: rendered.headers, tags: [job.emailId, profile.locale],
        }, fetchImpl);
        await store.logSend({
          id: newId(), user_id: profile.user_id, email_id: job.emailId, locale: profile.locale,
          subject_variant: rendered.subjectVariant, category: job.category, scheduled_at: now, sent_at: now,
          esp_message_id: messageId || null, status: 'sent', suppressed_reason: null,
          idempotency_key: job.idempotencyKey ?? null, local_ymd: local.ymd,
        });
        await store.budgetIncrement(utcYmd(now), 1);
        remaining -= 1;
        sendsLeftThisRun -= 1;
        report.sent++;
      } catch (e) {
        // No idempotency key on an error row: the next run may retry.
        await store.logSend({
          id: newId(), user_id: profile.user_id, email_id: job.emailId, locale: profile.locale, subject_variant: null,
          category: job.category, scheduled_at: now, sent_at: null, esp_message_id: null, status: 'error',
          suppressed_reason: `esp_error:${String((e as Error).message ?? e).slice(0, 120)}`, idempotency_key: null, local_ymd: local.ymd,
        });
        report.errors.push(`${profile.user_id}/${job.emailId}: ${String((e as Error).message ?? e).slice(0, 120)}`);
      }
    }
  };

  // ── 2. incremental scan ───────────────────────────────────────────────────
  try {
    const sa = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT_JSON);
    const token = await getAccessToken(sa, fetchImpl, now);
    const since = await store.getState('scan:since');
    const docs = await queryBackupsSince(token, env.FIREBASE_PROJECT_ID, since, Number(env.SCAN_LIMIT || 10), fetchImpl);
    for (const doc of docs) {
      report.scanned++;
      const snap = parseBackupPayload(doc.payload);
      const existing = await store.getProfile(doc.uid);
      const tz = isValidTimeZone(snap.hints.timezone) ? (snap.hints.timezone as string) : existing?.timezone ?? 'UTC';
      const country = (snap.hints.country ?? existing?.country_code ?? null)?.toUpperCase() ?? null;
      const lastOpen = snap.lastActiveYmd ? ymdToMs(snap.lastActiveYmd) : null;

      // Consent from the app's own consent record (1.6.2+), newest wins over
      // whatever the preference centre stored earlier.
      const hintAt = snap.hints.consent?.at ?? null;
      const consentPatch: Partial<ProfileRow> = {};
      if (snap.hints.consent && hintAt != null && hintAt > (existing?.consent_updated_at ?? 0)) {
        const c = snap.hints.consent;
        if (c.marketing) consentPatch.consent_marketing = c.marketing;
        if (typeof c.habit === 'boolean') consentPatch.consent_habit = c.habit ? 'true' : 'false';
        if (typeof c.badge === 'boolean') consentPatch.consent_badge = c.badge ? 'true' : 'false';
        consentPatch.consent_updated_at = hintAt;
      }

      if (!existing) {
        let email = snap.hints.email?.toLowerCase() ?? '';
        let firstName: string | null = null;
        let relay = email.endsWith('@privaterelay.appleid.com');
        if (!email) {
          // Older builds do not write the email into the backup: ask Firebase
          // Auth. A failure here stops the batch WITHOUT moving the cursor.
          const auth = await lookupAuthUser(token, env.FIREBASE_PROJECT_ID, doc.uid, fetchImpl);
          email = auth?.email ?? '';
          firstName = firstNameFrom(auth?.displayName);
          relay = auth?.isAppleRelay ?? false;
        }
        const strict = !country || STRICT_CONSENT_COUNTRIES.has(country);
        const signedUpAt = snap.firstLaunchYmd ? Math.min(ymdToMs(snap.firstLaunchYmd), doc.updatedAt) : doc.updatedAt;
        await store.upsertProfile({
          user_id: doc.uid, email, email_verified: 1, is_apple_relay: relay ? 1 : 0, first_name: firstName,
          locale: snap.locale, timezone: tz, country_code: country,
          consent_marketing: strict ? 'pending' : 'granted',
          consent_habit: strict ? 'pending' : 'true',
          consent_badge: strict ? 'pending' : 'true',
          ...consentPatch,
          signed_up_at: signedUpAt, last_backup_at: doc.updatedAt, last_app_open_at: lastOpen,
          plan_started: snap.planStarted ? 1 : 0,
        }, now);
        report.created++;
      } else {
        await store.upsertProfile({
          user_id: doc.uid, locale: snap.locale, timezone: tz, country_code: country,
          ...(snap.hints.email && !existing.email ? { email: snap.hints.email.toLowerCase() } : {}),
          ...consentPatch,
          last_backup_at: doc.updatedAt, last_app_open_at: lastOpen ?? existing.last_app_open_at,
          plan_started: snap.planStarted ? 1 : existing.plan_started,
        }, now);
      }
      await store.setState('scan:since', doc.updatedAtIso);

      // New reader → welcome #1 right away (transactional: no slot, no caps).
      const profile = await store.getProfile(doc.uid);
      if (profile && profile.email && (!existing || !existing.email)) {
        const local = localParts(new Date(now), profile.timezone);
        const jobs = await buildWelcomeJobs({ now, profile, local, store, baseUrl: env.PUBLIC_BASE_URL, welcomePlanSlug: env.WELCOME_PLAN_SLUG });
        await sendJobs(profile, jobs.filter(j => j.emailId === 'tx_welcome_1'));
      }
    }
  } catch (e) {
    report.errors.push(`scan: ${String((e as Error).message ?? e).slice(0, 200)}`);
  }

  // Cache distinctTimezones() once per run (sections 3 and 4 both need it).
  let cachedTimezones: string[] | null = null;
  const getTimezones = async (): Promise<string[]> => {
    if (!cachedTimezones) cachedTimezones = await store.distinctTimezones();
    return cachedTimezones;
  };

  // ── 3. the 09:00-local slot ───────────────────────────────────────────────
  try {
    if (sendsLeftThisRun > 0) {
      const zones = (await getTimezones()).filter(tz => localParts(new Date(now), tz).hour === 9);
      if (zones.length) {
        // Filter directly to the 2..15-day welcome window AND skip anyone who
        // already received/suppressed Welcome #3, so older cohorts never starve
        // new Day-2..14 readers behind `LIMIT 40`!
        const profiles = await store.profilesInTimezones(zones, 40, {
          emailId: 'tx_welcome_3',
          keySuffixes: [':welcome3'],
          signedUpMin: now - 15 * DAY,
          signedUpMax: now - 2 * DAY,
        });
        for (const profile of profiles) {
          if (sendsLeftThisRun <= 0) break;
          if (profile.signed_up_at == null || now - profile.signed_up_at < 2 * DAY) continue;   // cheap pre-filter
          const local = localParts(new Date(now), profile.timezone);
          const jobs = await buildWelcomeJobs({ now, profile, local, store, baseUrl: env.PUBLIC_BASE_URL, welcomePlanSlug: env.WELCOME_PLAN_SLUG });
          await sendJobs(profile, jobs);
        }
      }
    }
  } catch (e) {
    report.errors.push(`slot: ${String((e as Error).message ?? e).slice(0, 200)}`);
  }

  // ── 4. the devotional window ──────────────────────────────────────────────
  // Group active timezones by (issue.id, local.ymd) so all zones sharing a
  // calendar day run ONE batched query instead of N separate queries per tick.
  // `notDecided` still pages past readers already served this week or tried
  // today via the unique idempotency index.
  try {
    const startYmd = env.DEVOTIONAL_START_YMD;
    if (startYmd && sendsLeftThisRun > 0) {
      const heroReady = env.HERO_READY === '1';
      type ZoneGroup = { issue: NonNullable<ReturnType<typeof inDevotionalWindow>>; ymd: string; zones: string[]; localByTz: Map<string, ReturnType<typeof localParts>> };
      const groups = new Map<string, ZoneGroup>();
      for (const tz of await getTimezones()) {
        const local = localParts(new Date(now), tz);
        const issue = inDevotionalWindow(local, startYmd);
        if (!issue) continue;
        const gk = `${issue.id}|${local.ymd}`;
        let g = groups.get(gk);
        if (!g) {
          g = { issue, ymd: local.ymd, zones: [], localByTz: new Map() };
          groups.set(gk, g);
        }
        g.zones.push(tz);
        g.localByTz.set(tz, local);
      }
      for (const g of groups.values()) {
        if (sendsLeftThisRun <= 0) break;
        const profiles = await store.profilesInTimezones(g.zones, 40, {
          emailId: DEVOTIONAL_EMAIL_ID,
          keySuffixes: [devotionalKeySuffix(g.issue.id), devotionalDaySuffix(g.issue.id, g.ymd)],
        });
        for (const profile of profiles) {
          if (sendsLeftThisRun <= 0) break;
          const local = g.localByTz.get(profile.timezone) ?? localParts(new Date(now), profile.timezone);
          const jobs = await buildDevotionalJobs({
            now, profile, local, store, baseUrl: env.PUBLIC_BASE_URL, issue: g.issue, assetBase: env.ASSET_BASE, heroReady,
          });
          await sendJobs(profile, jobs);
        }
      }
    }
  } catch (e) {
    report.errors.push(`devotional: ${String((e as Error).message ?? e).slice(0, 200)}`);
  }

  report.budgetRemaining = remaining;
  return report;
}
