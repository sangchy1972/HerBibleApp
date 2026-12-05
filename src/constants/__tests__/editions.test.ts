import { EDITIONS, EDITION_IDS, defaultEditionFor, editionById, editionLang, editionsFor, isEditionId, type LanguageCode } from '../editions';
import { POLICIES } from '../aboutContent';
import { SOURCE_CATALOG } from '../../i18n/sourceCatalog';
import { STRINGS } from '../../i18n/strings';

const LANGS: LanguageCode[] = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'];

describe('editions', () => {
  it('ids are unique and the classic editions keep id === language code (legacy persisted values stay valid)', () => {
    expect(new Set(EDITION_IDS).size).toBe(EDITION_IDS.length);
    for (const lang of LANGS) {
      const classic = editionById(lang);
      expect(classic).toBeDefined();
      expect(classic.code).toBe(lang);
      expect(classic.modern).toBe(false);
      expect(isEditionId(lang)).toBe(true);
    }
    expect(isEditionId('kjv')).toBe(false);
    expect(isEditionId(null)).toBe(false);
  });

  it('every language has at least one edition; the modern text (where one exists) comes first and is the fresh-install default', () => {
    for (const lang of LANGS) {
      const list = editionsFor(lang);
      expect(list.length).toBeGreaterThan(0);
      const firstModern = list.findIndex(e => e.modern);
      const firstClassic = list.findIndex(e => !e.modern);
      if (firstModern >= 0) expect(firstModern).toBeLessThan(firstClassic);
      expect(defaultEditionFor(lang)).toBe(list[0].id);
    }
    expect(defaultEditionFor('en')).toBe('en-bsb');
    expect(defaultEditionFor('es')).toBe('es-pddpt');
    expect(defaultEditionFor('pt')).toBe('pt-blivre');
    expect(defaultEditionFor('de')).toBe('de');
  });

  it('editionLang maps every edition to its language and passes unknown ids through', () => {
    expect(editionLang('en-bsb')).toBe('en');
    expect(editionLang('es-bes')).toBe('es');
    expect(editionLang('pt-blivre')).toBe('pt');
    expect(editionLang('zh-Hant')).toBe('zh-Hant');
    expect(editionLang('nope')).toBe('nope');
  });

  it('modern editions come from the editions CDN family (with jsDelivr fallback where mirrored); classics from the corpus mirror; narration only where it was read from that text', () => {
    for (const e of EDITIONS) {
      if (e.modern) {
        expect(e.source).toMatch(/^https:\/\/verses\.everlandapps\.com\/editions\/v\d+\/[a-z-]+$/);
        if (e.fallback) {
          expect(e.fallback).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/gh\/sangchy1972\/pd-text-corpus@[0-9a-f]{40}\/bibles\/[a-z-]+$/);
        }
        expect(e.audio).toBe(false);
      } else {
        expect(e.source).toMatch(/\/corpus\/[0-9a-f]{8}\/bibles\/[A-Za-z-]+$/);
      }
      expect(e.source.endsWith(`/${e.id}`)).toBe(true);
    }

    const ntbt = editionById('es-ntbt');
    expect(ntbt.code).toBe('es');
    expect(ntbt.modern).toBe(true);
    expect(ntbt.audio).toBe(false);
    expect(ntbt.source).toBe('https://verses.everlandapps.com/editions/v1/es-ntbt');
    expect(ntbt.fallback).toBeUndefined();
  });

  it('keeps the mandatory official Spanish NTBT attribution and active link intact across all UI languages', () => {
    const requiredQuote = '«Santa Biblia, Nueva Traducción BibliaTodo (NTBT). Publicada por BibliaTodo Bible Society, sello editorial de BibliaTodo LLC.»';
    const editionsSection = POLICIES.acknowledgments.sections.find(s => s.headingKey === 'policy.ack.editions.h');
    expect(editionsSection?.bulletKeys).toContain('policy.ack.editions.b5');
    expect(editionsSection?.bulletLinks?.['policy.ack.editions.b5']).toEqual({
      label: 'BibliaTodo Bible Society',
      url: 'https://www.bibliatodo.com/ntbt/',
    });

    expect(SOURCE_CATALOG['policy.ack.editions.b5'].en).toContain(requiredQuote);
    for (const lang of LANGS) {
      if (lang === 'en') continue;
      const text = STRINGS[lang]['policy.ack.editions.b5'];
      expect(text).toContain(requiredQuote);
      expect(text).toContain('BibliaTodo Bible Society');
    }
  });

  it('every edition has a description in the source catalog', () => {
    for (const e of EDITIONS) {
      expect(e.descKey).toBe(`edition.${e.id}.desc`);
      expect(SOURCE_CATALOG[e.descKey as keyof typeof SOURCE_CATALOG]).toBeDefined();
    }
  });
});
