// Generates the Worker's static reference data from the app's own constants,
// so the email copy names plans and badges EXACTLY as the app shows them
// (HANDOFF §2, README "必须与 App 内字符串完全一致"). Re-run whenever
// featuredPlansSummary.ts or achievements.ts changes:
//
//   npx tsx workers/herbible-email/scripts/build_email_data.ts
//
// Output: workers/herbible-email/data/plans.json, data/badges.json — slim
// (only the fields the emails use) so the Worker bundle stays small.
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { FEATURED_PLANS_SUMMARY } from '../../../src/constants/featuredPlansSummary';
import { ACHIEVEMENTS } from '../../../src/constants/achievements';
import { badgeUrl } from '../../../src/constants/badgeImageCdn';
import { PLAN_COVER_CDN_BASE } from '../../../src/constants/plansApi';

const LOCALES = ['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'] as const;

const plans: Record<string, Record<string, { title: string; days: number; minutes: number; cover: string }>> = {};
for (const locale of LOCALES) {
  const list = (FEATURED_PLANS_SUMMARY as Record<string, typeof FEATURED_PLANS_SUMMARY['en']>)[locale] ?? [];
  plans[locale] = {};
  for (const p of list) {
    plans[locale][p.slug] = {
      title: p.title,
      days: p.duration || p.duration_days,
      minutes: p.minutes || p.estimated_minutes_per_day || 3,
      cover: `${PLAN_COVER_CDN_BASE}/${p.slug}.webp`,
    };
  }
}

const badges = ACHIEVEMENTS.map(a => ({
  id: a.id,
  category: a.category,
  rarity: a.rarity,
  repeatable: !!a.repeatable,
  image: badgeUrl(a.id),
  name: a.name,
  rule: a.rule,
}));

const out = resolve(__dirname, '..', 'data');
mkdirSync(out, { recursive: true });
writeFileSync(resolve(out, 'plans.json'), JSON.stringify(plans, null, 1) + '\n');
writeFileSync(resolve(out, 'badges.json'), JSON.stringify(badges, null, 1) + '\n');
console.log(`plans: ${Object.keys(plans.en).length} × ${LOCALES.length} locales; badges: ${badges.length}`);
