#!/usr/bin/env node
// Validates all 20 Christmas & Advent plans × 7 languages (140 JSON files)
// under `_cdn_ready/christmas_plans_v1/<lang>/<slug>.json` and emits the
// bundled summary module `src/constants/christmasPlansSummary.ts`.
//
// Usage:
//   node scripts/build_christmas_plans_summary.mjs

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SRC = '/Users/liwencao/HerBibleApp/_cdn_ready/christmas_plans_v1';
const OUT = '/Users/liwencao/HerBibleApp/src/constants/christmasPlansSummary.ts';
const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'];

// Canonical display order — Advent flagship first, then Women of Christmas,
// Holiday Heart, and Eve & New Year.
const ORDERED_SLUGS = [
  // Advent (5)
  'xmas-journey-to-christmas',
  'xmas-hope-peace-joy-love',
  'xmas-light-in-the-dark',
  'xmas-names-of-jesus',
  'xmas-birth-of-jesus',
  // Women of Christmas (5)
  'xmas-marys-yes',
  'xmas-elizabeth-waiting',
  'xmas-anna-faithful',
  'xmas-women-of-genealogy',
  'xmas-shepherds-and-wise-men',
  // Holiday Heart (6)
  'xmas-calm-in-holiday-rush',
  'xmas-grief-at-christmas',
  'xmas-lonely-holidays',
  'xmas-family-grace',
  'xmas-tired-mom-christmas',
  'xmas-contentment-season',
  // Eve & New Year (4)
  'xmas-silent-night',
  'xmas-psalms-of-december',
  'xmas-year-end-gratitude',
  'xmas-stepping-into-new-year',
];

const VALID_BOOKS = new Set([
  'GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA','1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG',
  'ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM','HAB','ZEP','HAG','ZEC','MAL',
  'MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL','EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE','2PE','1JN','2JN','3JN','JUD','REV',
]);

function validatePlan(raw, lang, slug) {
  const errors = [];
  const p = raw?.plan;
  if (!p) return [`${lang}/${slug}: missing plan header`];
  if (!p.title || !p.title.trim()) errors.push(`${lang}/${slug}: empty title`);
  if (!p.subtitle || !p.subtitle.trim()) errors.push(`${lang}/${slug}: empty subtitle`);
  if (!p.goal || !p.goal.trim()) errors.push(`${lang}/${slug}: empty goal`);
  if (p.category?.primary !== 'christmas') errors.push(`${lang}/${slug}: primary must be 'christmas' (got ${p.category?.primary})`);
  if (!Array.isArray(raw.days) || raw.days.length !== p.duration_days) {
    errors.push(`${lang}/${slug}: days.length=${raw.days?.length} !== duration_days=${p.duration_days}`);
  }
  for (const d of raw.days || []) {
    if (!d.title?.trim()) errors.push(`${lang}/${slug} day ${d.day}: empty day title`);
    if (!Array.isArray(d.sections) || d.sections.length < 3) {
      errors.push(`${lang}/${slug} day ${d.day}: fewer than 3 sections`);
      continue;
    }
    for (const s of d.sections) {
      if (s.type === 'scripture_focus') {
        const bc = String(s.verse?.book_code || '').toUpperCase();
        if (!VALID_BOOKS.has(bc)) errors.push(`${lang}/${slug} day ${d.day}: invalid book_code "${bc}"`);
        if (!s.verse?.text?.trim()) errors.push(`${lang}/${slug} day ${d.day}: empty scripture_focus text`);
      } else if (s.type === 'teaching') {
        if (!Array.isArray(s.paragraphs) || s.paragraphs.filter(x => x?.trim()).length < 2) {
          errors.push(`${lang}/${slug} day ${d.day}: teaching needs >=2 paragraphs`);
        }
      } else if (s.type === 'prayer') {
        if (!s.body?.trim()) errors.push(`${lang}/${slug} day ${d.day}: empty prayer body`);
      } else if (s.type === 'verse_wall') {
        for (const v of s.verses || []) {
          const bc = String(v.book_code || '').toUpperCase();
          if (!VALID_BOOKS.has(bc)) errors.push(`${lang}/${slug} day ${d.day}: invalid verse_wall book_code "${bc}"`);
          if (!v.text?.trim()) errors.push(`${lang}/${slug} day ${d.day}: empty verse_wall text`);
        }
      }
    }
  }
  return errors;
}

function slim(raw, slug) {
  const p = raw.plan;
  return {
    id: p.id,
    slug,
    topicSlug: slug,
    title: p.title,
    subtitle: p.subtitle || '',
    goal: p.goal || '',
    primary: 'christmas',
    primaryLabel: p.category?.primary_label || 'Christmas & Advent',
    secondary: p.category?.secondary || 'advent',
    secondaryLabel: p.category?.secondary_label || 'Advent',
    duration: p.duration_days,
    duration_days: p.duration_days,
    minutes: p.estimated_minutes_per_day || 4,
    estimated_minutes_per_day: p.estimated_minutes_per_day || 4,
    colorPrimary: p.cover?.color_primary || '#8E2A3F',
    colorSecondary: p.cover?.color_secondary || '#3B2838',
    cover: '',
  };
}

const out = {};
const allErrors = [];
let totalFiles = 0;

for (const lang of LANGS) {
  out[lang] = [];
  for (const slug of ORDERED_SLUGS) {
    const file = join(SRC, lang, `${slug}.json`);
    if (!existsSync(file)) {
      allErrors.push(`MISSING: ${lang}/${slug}.json`);
      continue;
    }
    totalFiles++;
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    allErrors.push(...validatePlan(raw, lang, slug));
    out[lang].push(slim(raw, slug));
  }
  console.log(`  ${lang.padEnd(8)} ${out[lang].length}/${ORDERED_SLUGS.length} plans`);
}

// Guardrail: verify zh-Hant is genuinely distinct from zh-Hans.
const zhSimpTitles = out['zh-Hans'].map(p => p.title).join('|');
const zhTradTitles = out['zh-Hant'].map(p => p.title).join('|');
if (zhSimpTitles && zhSimpTitles === zhTradTitles) {
  allErrors.push('zh-Hant titles are identical to zh-Hans!');
}

if (allErrors.length > 0) {
  console.error(`\nFAILED validation (${allErrors.length} issues):`);
  for (const e of allErrors.slice(0, 40)) console.error('  -', e);
  process.exit(1);
}

const ts = `// AUTO-GENERATED by scripts/build_christmas_plans_summary.mjs.
// 20 Christmas & Advent plans × 7 languages (140 CDN JSONs at
// https://covers.everlandapps.com/seasonal-plans/v1/<lang>/<slug>.json).
// Do NOT hand-edit.
import type { LanguageCode } from '../state/TranslationsContext';
import type { PlanSummary } from './featuredPlansSummary';

export const CHRISTMAS_PLANS_SUMMARY: Record<LanguageCode, PlanSummary[]> =
  ${JSON.stringify(out, null, 2)} as const;
`;

writeFileSync(OUT, ts);
console.log(`\nValidated ${totalFiles}/140 JSON files cleanly!`);
console.log(`Wrote ${OUT} (${(ts.length / 1024).toFixed(1)} KB)`);
