// Original-language lexicon (owner 2026-09-17) — dev-guide §11c. Long-press a
// word in the KJV reader → the Hebrew / Greek word behind it, its part of
// speech and form, a ≤60-word meaning from BDB / Abbott-Smith, how often and
// how the KJV renders it, and every verse it occurs in.
//
// Data is built by scripts/build_lexicon.mjs from the CrossWire KJV module
// (word-level Strong's tagging), STEPBible's brief lexicons (CC BY 4.0) and
// Open Scriptures' BDB (CC BY 4.0), and lives on the CDN, path-versioned like
// every other content set: a re-cut goes to the next /vN with LEXICON_CDN_BASE
// and LEXICON_VERSION bumped together — never overwrite shipped keys.
export const LEXICON_CDN_BASE = 'https://verses.everlandapps.com/lexicon/v1';
export const LEXICON_VERSION = 1;

/** The only edition the tagging describes. */
export const LEXICON_EDITION_ID = 'en';

export const lexiconChapterUrl = (slug: string, chapter: number) => `${LEXICON_CDN_BASE}/kjv/${slug}/${chapter}.json`;
export const lexiconEntryUrl = (id: string) => `${LEXICON_CDN_BASE}/entry/${encodeURIComponent(id)}.json`;
export const lexiconFullUrl = (id: string) => `${LEXICON_CDN_BASE}/full/${encodeURIComponent(id)}.json`;
export const lexiconRefsUrl = (id: string) => `${LEXICON_CDN_BASE}/refs/${encodeURIComponent(id)}.json`;
export const lexiconIndexUrl = () => `${LEXICON_CDN_BASE}/index.json`;

/** A tagged verse: plain strings between tagged tuples [text, "H7225 H853", "TH8804" | "T-NSM N-NSM" | ""]. */
export type TaggedSegment = string | [string, string, string];
export interface TaggedVerse { n: number; w: TaggedSegment[] | null }
export interface TaggedChapter { v: number; book: string; chapter: number; verses: TaggedVerse[] }

export type LexiconRef = [string, string];          // ["genesis 1:1", "…*In the beginning* God created…"]
export interface LexiconEntry {
  v: number;
  id: string;                  // "H7225" | "G3056"
  lang: 'H' | 'G';
  lemma: string | null;        // רֵאשִׁית / λόγος
  translit: string | null;     // re.shit / logos
  pos: string | null;          // "noun, feminine"
  gloss: string | null;        // "first: beginning"
  senses: string[];            // ≤ 4 lines, ≤ 60 words in all
  source: 'bdb' | 'abbott-smith' | null;
  hasFull: boolean;
  kjv: { count: number; verses: number; ot: number; nt: number; renderings: Array<[string, number]> };
  refs: LexiconRef[];          // the first 40
  refsTotal: number;
  hasRefs: boolean;            // refs/<id>.json exists (more than 40)
}
export interface LexiconFull { id: string; source: 'bdb' | 'abbott-smith'; text: string }
export interface LexiconRefs { id: string; total: number; truncated: boolean; refs: LexiconRef[] }
/** [id, lemma, translit, gloss, count, topRendering] */
export type LexiconIndexRow = [string, string, string, string, number, string];
export interface LexiconIndex { v: number; entries: LexiconIndexRow[] }

// Untranslatable grammar the KJV phrase also carries: the Hebrew object marker
// and the Greek article. When a phrase has several numbers, the LAST one that
// is not a particle is the word she meant ("the Word" → G3056, not G3588).
// STEP's short part-of-speech codes for the function words the build's table
// did not map (audit 2026-09-18: "G846 · p" on the card). lexicon/v1 is
// immutable, so the client decodes them; the next cut maps them at build time.
const POS_CODES: Record<string, string> = {
  p: 'pronoun', s: 'possessive pronoun', t: 'article', r: 'relative pronoun', x: 'indefinite pronoun',
  d: 'demonstrative pronoun', q: 'interrogative pronoun', k: 'correlative pronoun', f: 'reflexive pronoun',
  c: 'reciprocal pronoun', i: 'interrogative', inj: 'interjection', relp: 'relative particle', part: 'particle',
  prt: 'particle', pron: 'pronoun', intj: 'interjection', art: 'article', adv: 'adverb', prep: 'preposition',
  conj: 'conjunction', adj: 'adjective', num: 'numeral', n: 'noun', v: 'verb',
};
/** "p" → "pronoun"; "noun, feminine" stays as it is. */
export function humanizePos(pos: string | null | undefined): string {
  const p = (pos ?? '').trim();
  if (!p) return '';
  const m = /^([A-Za-z]+)(.*)$/.exec(p);
  if (!m) return p;
  const mapped = POS_CODES[m[1].toLowerCase()];
  return mapped ? `${mapped}${m[2]}` : p;
}

const PARTICLES = new Set(['H853', 'G3588']);
export function primaryStrongs(ids: string[]): string {
  for (let i = ids.length - 1; i >= 0; i--) if (!PARTICLES.has(ids[i])) return ids[i];
  return ids[0];
}
export const isParticle = (id: string) => PARTICLES.has(id);

/** "genesis 1:1" → { slug, chapter, verse } (the ref format the build emits). */
export function parseLexiconRef(ref: string): { slug: string; chapter: number; verse: number } | null {
  const m = /^([a-z\-]+) (\d+):(\d+)$/.exec(ref);
  return m ? { slug: m[1], chapter: Number(m[2]), verse: Number(m[3]) } : null;
}
