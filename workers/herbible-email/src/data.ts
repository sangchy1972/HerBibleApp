// Static reference data generated from the app's own constants by
// scripts/build_email_data.ts — plan titles and badge names EXACTLY as the app
// shows them, per locale. Never edit the JSON by hand; re-run the script.
import plansJson from '../data/plans.json';
import badgesJson from '../data/badges.json';
import type { Locale } from './types';

export interface PlanInfo { title: string; days: number; minutes: number; cover: string }
export interface BadgeInfo {
  id: string;
  category: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  repeatable: boolean;
  image: string;
  name: Partial<Record<Locale, string>>;
  rule: Partial<Record<Locale, string>>;
}

const PLANS = plansJson as unknown as Record<Locale, Record<string, PlanInfo>>;
const BADGES = badgesJson as unknown as BadgeInfo[];
const BADGE_BY_ID = new Map(BADGES.map(b => [b.id, b]));

export function planInfo(locale: Locale, slug: string): PlanInfo | null {
  return PLANS[locale]?.[slug] ?? PLANS.en?.[slug] ?? null;
}

// The welcome mail's "we picked a short plan": one fixed five-day plan that
// exists in every locale. Configurable via WELCOME_PLAN_SLUG; the fallback is
// the first five-day plan present in all seven languages.
export function welcomePlanSlug(preferred?: string): string {
  const inAll = (slug: string) => (['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'] as Locale[]).every(l => !!PLANS[l]?.[slug]);
  if (preferred && inAll(preferred)) return preferred;
  for (const [slug, p] of Object.entries(PLANS.en)) if (p.days === 5 && inAll(slug)) return slug;
  return Object.keys(PLANS.en)[0];
}

export function badgeInfo(id: string): BadgeInfo | null {
  return BADGE_BY_ID.get(id) ?? null;
}

export function badgeName(id: string, locale: Locale): string | null {
  const b = BADGE_BY_ID.get(id);
  return b?.name[locale] ?? b?.name.en ?? null;
}

export function badgeRule(id: string, locale: Locale): string | null {
  const b = BADGE_BY_ID.get(id);
  return b?.rule[locale] ?? b?.rule.en ?? null;
}

// Owner 2026-09-05: milestone badges mail on the day, the rest go to the
// Monday digest, onboarding-grade ones stay in-app. Rarity is the app's own
// signal for that, so the tier table starts from it; `badge_email_config` in
// D1 overrides per badge once the owner reviews the split.
export type EmailTier = 'S' | 'A' | 'B' | 'C' | 'none';
export function defaultTier(b: BadgeInfo): EmailTier {
  if (b.rarity === 'legendary') return 'S';
  if (b.rarity === 'epic') return 'A';
  if (b.rarity === 'rare') return 'B';
  return 'C';
}

export const ALL_BADGES: readonly BadgeInfo[] = BADGES;
