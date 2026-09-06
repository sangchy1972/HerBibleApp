// Mirror of scripts/validate.py so the copy packs are gated by `npm test` too:
// key parity, variable parity, brace hygiene, and the brand rules the owner
// fixed on 2026-09-05 (store identities for es/pt, "Her Bible" everywhere else).
import { COPY, normalizeLocale } from '../src/copy';
import { LOCALES } from '../src/types';

const VAR_RE = /\{\{(\w+)\}\}/g;

function leaves(node: unknown, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (node && typeof node === 'object' && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k.startsWith('_')) continue;
      for (const [kk, vv] of leaves(v, prefix ? `${prefix}.${k}` : k)) out.set(kk, vv);
    }
  } else if (typeof node === 'string') {
    out.set(prefix, node);
  }
  return out;
}

describe('copy packs', () => {
  const master = leaves(COPY.en);

  test('all seven locales load with 22 emails each', () => {
    for (const l of LOCALES) expect(Object.keys(COPY[l].emails)).toHaveLength(22);
  });

  test.each(LOCALES.filter(l => l !== 'en'))('%s has exactly the master key set', (l) => {
    const loc = leaves(COPY[l]);
    const missing = [...master.keys()].filter(k => !loc.has(k));
    const extra = [...loc.keys()].filter(k => !master.has(k));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  test.each(LOCALES.filter(l => l !== 'en'))('%s keeps every {{variable}} of the master', (l) => {
    const loc = leaves(COPY[l]);
    const bad: string[] = [];
    for (const [k, en] of master) {
      const a = new Set(Array.from(en.matchAll(VAR_RE), m => m[1]));
      const b = new Set(Array.from((loc.get(k) ?? '').matchAll(VAR_RE), m => m[1]));
      if (a.size !== b.size || [...a].some(x => !b.has(x))) bad.push(k);
      const s = loc.get(k) ?? '';
      if ((s.match(/\{\{|\}\}/g) ?? []).length !== (s.match(VAR_RE) ?? []).length * 2) bad.push(`${k} (braces)`);
    }
    expect(bad).toEqual([]);
  });

  test('no placeholder values survive into the bundle', () => {
    for (const l of LOCALES) {
      const json = JSON.stringify(COPY[l]);
      expect(json).not.toMatch(/TODO_|herbible\.app/);
    }
  });

  test('brand identity follows the store edition (owner 2026-09-05)', () => {
    expect(COPY.es.brand.name).toBe('Biblia para Ella');
    expect(COPY.pt.brand.name).toBe('Bíblia para Ela');
    expect(COPY.es.brand.icon_url).toMatch(/icon-es-256\.png$/);
    expect(COPY.pt.brand.icon_url).toMatch(/icon-pt-256\.png$/);
    for (const l of ['en', 'fr', 'de', 'zh-Hans', 'zh-Hant'] as const) {
      expect(COPY[l].brand.name).toBe('Her Bible');
      expect(COPY[l].brand.sender_name_tx).toBe('Her Bible');
      expect(COPY[l].brand.sender_name_marketing).toBe('Her Bible');
      expect(COPY[l].brand.icon_url).toMatch(/icon-en-256\.png$/);
    }
    for (const l of LOCALES) expect(COPY[l].brand.company_legal_name).toBe('Everland Technology Limited');
  });

  test('translation names match the editions the app actually ships', () => {
    expect(COPY.fr.brand.translation_name).toBe('Louis Segond 1910');
    expect(COPY.de.brand.translation_name).toBe('Lutherbibel 1912');
    expect(COPY['zh-Hans'].brand.translation_name).toMatch(/和合本/);
    expect(COPY['zh-Hant'].brand.translation_name).toMatch(/和合本/);
  });
});

describe('normalizeLocale', () => {
  test('exact app codes pass through', () => {
    for (const l of LOCALES) expect(normalizeLocale(l)).toBe(l);
  });
  test('regional / legacy tags resolve, unknown falls back to en', () => {
    expect(normalizeLocale('pt-BR')).toBe('pt');
    expect(normalizeLocale('es-419')).toBe('es');
    expect(normalizeLocale('zh')).toBe('zh-Hans');
    expect(normalizeLocale('zh-CN')).toBe('zh-Hans');
    expect(normalizeLocale('zh-TW')).toBe('zh-Hant');
    expect(normalizeLocale('zh_HK')).toBe('zh-Hant');
    expect(normalizeLocale('ja')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
    expect(normalizeLocale('')).toBe('en');
  });
});
