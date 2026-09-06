// Candidate builders: which emails a reader is due, with their variables and
// links. Milestone 2 = the welcome series. Habit / badge / content / winback
// builders plug into the same shape later (HANDOFF §7's trigger table).
import type { Candidate } from './policy';
import type { RenderLinks, Vars } from './render';
import type { ProfileRow } from './store';
import type { Store } from './store';
import type { LocalParts } from './schedule';
import { COPY } from './copy';
import { planInfo, welcomePlanSlug } from './data';
import { DEVOTIONAL_EMAIL_ID, type DevotionalIssue } from './devotionals';
import type { Locale } from './types';

export interface EmailJob extends Candidate {
  vars: Vars;
  links: RenderLinks;
  // Key written on a SUPPRESSED row instead of `idempotencyKey`, for mail that
  // may try again later (the devotional's Thursday retry): a day-scoped key
  // logs one row per attempt without sealing the send itself.
  suppressKey?: string;
}

export interface CandidateContext {
  now: number;
  profile: ProfileRow;
  local: LocalParts;
  store: Store;
  baseUrl: string;                 // PUBLIC_BASE_URL — links go through /go
  welcomePlanSlug?: string;
}

const DAY = 86_400_000;
// A reader first seen more than two weeks after her first launch is not new —
// she must never receive the welcome series just because the Worker launched.
export const WELCOME_WINDOW_DAYS = 14;
export const WELCOME_SLOT_HOUR = 9;

export function commonLinks(baseUrl: string, profile: ProfileRow, category: string): RenderLinks {
  const t = encodeURIComponent(profile.unsubscribe_token);
  const c = category === 'content' || category === 'lifecycle' ? 'marketing' : category;
  return {
    prefs: `${baseUrl}/email/prefs?token=${t}`,
    pause: `${baseUrl}/email/prefs?token=${t}&pause=30`,
    unsubscribe: `${baseUrl}/email/unsubscribe?token=${t}&c=${encodeURIComponent(c)}`,
  };
}

export function goLink(baseUrl: string, to: string, locale: string): string {
  return `${baseUrl}/go?to=${encodeURIComponent(to)}&l=${encodeURIComponent(locale)}`;
}

export async function buildWelcomeJobs(ctx: CandidateContext): Promise<EmailJob[]> {
  const { profile, now, store, baseUrl } = ctx;
  if (!profile.email || profile.signed_up_at == null) return [];
  const ageDays = (now - profile.signed_up_at) / DAY;
  if (ageDays > WELCOME_WINDOW_DAYS) return [];

  const locale = profile.locale as Locale;
  const slug = welcomePlanSlug(ctx.welcomePlanSlug);
  const plan = planInfo(locale, slug);
  const base: Vars = { first_name: profile.first_name, email: profile.email };
  const jobs: EmailJob[] = [];

  const key = (n: number) => `${profile.user_id}:welcome${n}`;

  if (!(await store.hasDecided(profile.user_id, 'tx_welcome_1', key(1)))) {
    jobs.push({
      emailId: 'tx_welcome_1', category: 'transactional', priority: 2, enqueuedAt: now, idempotencyKey: key(1),
      vars: { ...base, plan_title: plan?.title, plan_total_days: plan?.days, read_minutes: plan?.minutes ?? 3 },
      links: {
        ...commonLinks(baseUrl, profile, 'transactional'),
        cta_primary: goLink(baseUrl, `plan/${slug}`, locale),
        cta_secondary: goLink(baseUrl, 'plans', locale),
        plan_urls: [goLink(baseUrl, `plan/${slug}`, locale)],
        plan_covers: plan ? [plan.cover] : undefined,
      },
    });
    // The rest of the series never rides along with #1 in the same run.
    return jobs;
  }

  if (ctx.local.hour !== WELCOME_SLOT_HOUR) return jobs;

  if (ageDays >= 2 && !(await store.hasDecided(profile.user_id, 'tx_welcome_2', key(2)))) {
    jobs.push({
      emailId: 'tx_welcome_2', category: 'transactional', priority: 3, enqueuedAt: now, idempotencyKey: key(2),
      suppressed: profile.plan_started ? 'already_started_plan' : undefined,
      vars: { ...base },
      links: {
        ...commonLinks(baseUrl, profile, 'transactional'),
        cta_primary: goLink(baseUrl, 'verse-of-day', locale),
        cta_secondary: goLink(baseUrl, 'plans', locale),
      },
    });
  }
  if (ageDays >= 5 && !(await store.hasDecided(profile.user_id, 'tx_welcome_3', key(3)))) {
    jobs.push({
      emailId: 'tx_welcome_3', category: 'transactional', priority: 3, enqueuedAt: now, idempotencyKey: key(3),
      vars: { ...base },
      links: {
        ...commonLinks(baseUrl, profile, 'transactional'),
        cta_primary: goLink(baseUrl, 'badges', locale),
        cta_secondary: goLink(baseUrl, 'verse-of-day', locale),
      },
    });
  }
  return jobs;
}

// ── weekly devotional ────────────────────────────────────────────────────────
export const devotionalKeySuffix = (issueId: string) => `:devotional:${issueId}`;
export const devotionalDaySuffix = (issueId: string, ymd: string) => `:devotional:${issueId}:${ymd}`;

export interface DevotionalContext extends CandidateContext {
  issue: DevotionalIssue;
  assetBase: string;
  heroReady: boolean;
}

export async function buildDevotionalJobs(ctx: DevotionalContext): Promise<EmailJob[]> {
  const { profile, now, store, baseUrl, issue, local } = ctx;
  if (!profile.email) return [];
  const locale = profile.locale as Locale;
  const content = issue.locales[locale];
  if (!content) return [];
  const key = profile.user_id + devotionalKeySuffix(issue.id);
  const dayKey = profile.user_id + devotionalDaySuffix(issue.id, local.ymd);
  if (await store.hasDecided(profile.user_id, DEVOTIONAL_EMAIL_ID, key)) return [];
  if (await store.hasDecided(profile.user_id, DEVOTIONAL_EMAIL_ID, dayKey)) return [];

  // The pack's greeting carries the name slot itself; with no name on file the
  // locale's generic greeting steps in (never "Hi ,").
  const greeting = profile.first_name
    ? content.greeting.replace(/\{\{first_name\}\}/g, profile.first_name)
    : COPY[locale]?.common.greeting_no_name ?? '';
  const vars: Vars = {
    first_name: profile.first_name, email: profile.email, greeting,
    theme_title: content.theme_title, theme_hook: content.theme_hook, theme_subhook: content.theme_subhook,
    opening_quote: content.opening_quote, empathy_paragraph: content.empathy_paragraph, author_note: content.author_note,
    scripture_transition: content.scripture_transition, verse_ref: content.verse_ref, verse_text: content.verse_text,
    reflection_paragraph: content.reflection_paragraph, invitation: content.invitation, closing_line: content.closing_line,
    sign_off: content.sign_off, author_name: content.author_name,
  };
  content.plans.forEach((p, i) => { vars[`plan_${i + 1}_title`] = p.title; vars[`plan_${i + 1}_days`] = p.days; });
  const hero = ctx.heroReady && issue.hero != null ? `${ctx.assetBase}/hero/v1/${String(issue.hero).padStart(2, '0')}.jpg` : undefined;
  return [{
    emailId: DEVOTIONAL_EMAIL_ID, category: 'content', priority: 8, enqueuedAt: now,
    idempotencyKey: key, suppressKey: dayKey,
    vars,
    links: {
      ...commonLinks(baseUrl, profile, 'content'),
      cta_primary: goLink(baseUrl, 'plans', locale),
      plan_urls: content.plans.map(p => goLink(baseUrl, `plan/${p.slug}`, locale)),
      plan_covers: content.plans.map(p => p.cover),
      hero_image: hero,
      hero_alt: hero ? content.theme_title : undefined,
    },
  }];
}
