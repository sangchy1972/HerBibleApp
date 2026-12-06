import { CHRISTMAS_PLANS_SUMMARY } from '../src/constants/christmasPlansSummary';
import {
  PLAN_SECTIONS,
  PLAN_SECTION_LABELS,
  SEASONAL_PLANS_CDN_BASE,
  SUBTAB_ORDER,
  SUBTAB_OVERRIDE,
} from '../src/constants/plansApi';

const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'] as const;

describe('Christmas & Advent 20-plan special', () => {
  test('ships 20 plans in all 7 UI languages with matching slugs and durations', () => {
    const base = CHRISTMAS_PLANS_SUMMARY.en;
    expect(base).toHaveLength(20);
    for (const lang of LANGS) {
      const list = CHRISTMAS_PLANS_SUMMARY[lang];
      expect(list).toHaveLength(20);
      expect(list.map(p => p.slug)).toEqual(base.map(p => p.slug));
      expect(list.map(p => p.duration)).toEqual(base.map(p => p.duration));
      for (const p of list) {
        expect(p.primary).toBe('christmas');
        expect(p.slug.startsWith('xmas-')).toBe(true);
        expect(p.title.trim().length).toBeGreaterThan(0);
        expect(p.subtitle.trim().length).toBeGreaterThan(0);
      }
    }
  });

  test('zh-Hant titles are genuinely Traditional Chinese (not copied from zh-Hans)', () => {
    const sc = CHRISTMAS_PLANS_SUMMARY['zh-Hans'].map(p => p.title).join('|');
    const tc = CHRISTMAS_PLANS_SUMMARY['zh-Hant'].map(p => p.title).join('|');
    expect(tc).not.toEqual(sc);
  });

  test('every Christmas plan slug is mapped cleanly in PLAN_SECTIONS and SUBTAB_OVERRIDE', () => {
    expect(PLAN_SECTIONS).toContain('christmas');
    expect(PLAN_SECTION_LABELS.christmas).toBe('plansMeta.section.christmas');
    expect(SEASONAL_PLANS_CDN_BASE).toBe('https://covers.everlandapps.com/seasonal-plans/v1');

    const subtabIds = new Set(SUBTAB_ORDER.christmas.map(s => s.id));
    expect(subtabIds.size).toBe(4);
    for (const p of CHRISTMAS_PLANS_SUMMARY.en) {
      const ov = SUBTAB_OVERRIDE.christmas[p.slug];
      expect(ov).toBeDefined();
      expect(subtabIds.has(ov.id)).toBe(true);
    }
  });
});
