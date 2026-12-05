// The Bible editions the app can show — one language, several texts (owner
// 2026-09-14: "give ES / PT / EN users a choice of Bibles").
//
// Two ids that used to be one thing: `code` is the LANGUAGE (book names,
// versification, daily-verse labels, commentary, narration folder — everything
// keyed by tongue) and `id` is the EDITION (chapter cache keys, download state,
// CDN path). The seven classic editions keep `id === code`, so a persisted
// choice from before editions existed is still a valid id.
//
// The modern editions are served from our own R2 family
// (verses.everlandapps.com/editions/v1/<id>/…, scripts/upload_editions_r2.sh)
// with jsDelivr as the per-request fallback, exactly like the corpus mirror;
// the texts and their licences are documented in pd-text-corpus (bibles/<id>,
// README "Modern free editions"). Attribution for the CC BY editions lives in
// About → Acknowledgments (constants/aboutContent.ts) — keep it in step with
// this list.
import { CORPUS_CDN_BASE, EDITIONS_CDN_ROOT, EDITIONS_FALLBACK_ROOT } from './corpus';

export type LanguageCode = 'en' | 'zh-Hans' | 'zh-Hant' | 'de' | 'fr' | 'es' | 'pt';
export type EditionId = LanguageCode | 'en-bsb' | 'es-pddpt' | 'es-ntbt' | 'es-bes' | 'pt-blivre';

export interface Edition {
  id: EditionId;
  code: LanguageCode;
  language: string;       // English-language name of the tongue
  nativeName: string;     // shown in the language picker
  edition: string;        // the text's own name, shown in the edition picker
  descKey: string;        // i18n key — one line on what this text reads like
  source: string;         // chapter-JSON root (…/<id>)
  fallback?: string;      // jsDelivr root for the same tree (per-request failover)
  modern: boolean;        // contemporary wording — the default for a fresh install
  /** Narration on audio.everlandapps.com exists for THIS text: the human-read
   *  EN/ES/PT sets and the legacy Simplified-Chinese TTS set (`audio/zh-Hans/`,
   *  every chapter + timestamps, verified 2026-09-22). The modern editions have
   *  none yet, and zh-Hant/de/fr never had any, so the reader hides Listen for
   *  them rather than play words that don't match the page. 1.6.4 wrongly set
   *  zh-Hans to false — "no human-read set" is not "no narration" — and every
   *  Simplified-Chinese reader lost the button until 1.7.1. */
  audio: boolean;
}

const classic = (id: LanguageCode, language: string, nativeName: string, edition: string, audio: boolean): Edition => ({
  id, code: id, language, nativeName, edition, descKey: `edition.${id}.desc`,
  source: `${CORPUS_CDN_BASE}/${id}`, modern: false, audio,
});
const modern = (
  id: Exclude<EditionId, LanguageCode>,
  code: LanguageCode,
  language: string,
  nativeName: string,
  edition: string,
  hasJsDelivrFallback = true,
): Edition => ({
  id, code, language, nativeName, edition, descKey: `edition.${id}.desc`,
  source: `${EDITIONS_CDN_ROOT}/${id}`,
  ...(hasJsDelivrFallback ? { fallback: `${EDITIONS_FALLBACK_ROOT}/${id}` } : {}),
  modern: true, audio: false,
});

// Order within a language = picker order: the modern text first, then the classic.
export const EDITIONS: readonly Edition[] = [
  modern('en-bsb', 'en', 'English', 'English', 'Berean Standard Bible'),
  classic('en', 'English', 'English', 'King James Version 1769', true),
  classic('zh-Hans', 'Simplified Chinese', '简体中文', '圣经和合本 1919（简体）', true),
  classic('zh-Hant', 'Traditional Chinese', '繁體中文', '聖經和合本 1919（繁體）', false),
  classic('de', 'German', 'Deutsch', 'Lutherbibel 1912', false),
  classic('fr', 'French', 'Français', 'Louis Segond 1910', false),
  modern('es-pddpt', 'es', 'Spanish', 'Español', 'Palabra de Dios para ti'),
  modern('es-ntbt', 'es', 'Spanish', 'Español', 'Nueva Traducción BibliaTodo (NTBT)', false),
  modern('es-bes', 'es', 'Spanish', 'Español', 'La Biblia en Español Sencillo'),
  classic('es', 'Spanish', 'Español', 'Reina-Valera 1909', true),
  modern('pt-blivre', 'pt', 'Portuguese', 'Português', 'Bíblia Livre'),
  classic('pt', 'Portuguese', 'Português', 'João Ferreira de Almeida', true),
];

export const EDITION_IDS: readonly EditionId[] = EDITIONS.map(e => e.id);

export function isEditionId(v: unknown): v is EditionId {
  return typeof v === 'string' && EDITIONS.some(e => e.id === v);
}

export function editionById(id: EditionId): Edition {
  return EDITIONS.find(e => e.id === id) as Edition;
}

/** The language an edition id belongs to; unknown ids fall back to the id
 *  itself so a stale key still localizes as well as it did before. */
export function editionLang(id: string): LanguageCode {
  return (EDITIONS.find(e => e.id === id)?.code ?? id) as LanguageCode;
}

/** Every edition of a language, picker order (modern first). */
export function editionsFor(code: LanguageCode): Edition[] {
  return EDITIONS.filter(e => e.code === code);
}

/** What a fresh install reads in a language: the modern text where one
 *  exists (readability is the retention bet — owner 2026-09-14), else the
 *  classic one. Existing users keep whatever they had (see TranslationsContext). */
export function defaultEditionFor(code: LanguageCode): EditionId {
  return (editionsFor(code)[0] ?? editionById(code)).id;
}

/** When a reader is on a modern edition that has no matching narration yet
 *  (e.g. en-bsb, es-pddpt, pt-blivre), returns the same-language edition that
 *  DOES carry narration (KJV, RV1909, Almeida) so the Listen button can offer
 *  a one-tap switch instead of vanishing. Returns null if the edition already
 *  has audio or if no edition in that language has audio. */
export function audioCompanionEdition(edition: Edition): Edition | null {
  if (edition.audio) return null;
  return EDITIONS.find(e => e.code === edition.code && e.audio) ?? null;
}
