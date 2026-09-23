#!/usr/bin/env node
// "Her Story" — the in-app 3-day story series (dev-guide §11d).
//
// Turns a delivered pack (the email team's `devotional-weekly-v1` JSON: one
// piece = title + paragraphs keyed by shared ids + a verse reference, in seven
// languages) into the CDN layout the app reads:
//   stories/v<N>/index.json            append-only catalogue (the ONE mutable key)
//   stories/v<N>/<lang>/<id>.json      one immutable article per language
// and, with --bundle, the offline floor `src/constants/storiesBundled.ts`
// (the first pieces of the index, so the home card paints on a fresh install
// with no network).
//
// Verse text NEVER comes from the pack: it is the app's own classic edition,
// resolved per language through scripts/lib/local_ref.mjs (de/fr versification)
// — the pack's verse is only diffed against it (a warning, never shipped).
//
// Usage:
//   node scripts/build_stories.mjs --batch <pack.json> [--meta <meta.json>]
//        [--published <previous index.json>] [--corpus <dir>] [--vmap <file>]
//        [--out <dir>] [--version 1] [--bundle src/constants/storiesBundled.ts] [--bundle-max 3]
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { makeLocalRef } from './lib/local_ref.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter(Boolean));
const REPO = resolve(new URL('..', import.meta.url).pathname);
const BATCH = args.batch ? resolve(args.batch) : null;
const META = args.meta ? resolve(args.meta) : null;
const PUBLISHED = args.published ? resolve(args.published) : null;
const CORPUS = resolve(args.corpus ?? '/Users/liwencao/pd-text-corpus-work');
const VMAP = resolve(args.vmap ?? '/Users/liwencao/pd-text-corpus-work/_work/topic-tags/versification-map.json');
const OUT = resolve(args.out ?? 'build/stories');
const VERSION = String(args.version ?? '1');
const BUNDLE = args.bundle ? resolve(args.bundle) : null;
const BUNDLE_MAX = Number(args['bundle-max'] ?? 3);
const CADENCE_DAYS = 3;
if (!BATCH || !existsSync(BATCH)) { console.error('need --batch <pack.json>'); process.exit(1); }
if (!existsSync(join(CORPUS, 'bibles'))) { console.error(`no bibles/ under ${CORPUS}`); process.exit(1); }

const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'fr', 'de'];
const PACK_LANG = { en: 'en', 'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant', es: 'es', pt: 'pt', fr: 'fr', de: 'de' };
// Short source labels for the scripture block — the app's classic editions
// (constants/editions.ts), abbreviated the way the reader's About page does.
const VERSE_SOURCE = { en: 'KJV', 'zh-Hans': '和合本', 'zh-Hant': '和合本', es: 'Reina-Valera 1909', pt: 'Almeida', fr: 'Louis Segond 1910', de: 'Lutherbibel 1912' };
const CJK = new Set(['zh-Hans', 'zh-Hant']);
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
// Comparison key: letters and digits only, lower-cased — punctuation, quotes,
// poetry-line capitals and spacing never decide whether an excerpt is faithful.
const fold = (s) => normalize(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const warnings = [];
const errors = [];
const warn = (m) => warnings.push(m);
const fail = (m) => errors.push(m);

// English book names (as a content team writes them) → the app's slugs.
const BOOKS = {
  genesis: 'genesis', exodus: 'exodus', leviticus: 'leviticus', numbers: 'numbers', deuteronomy: 'deuteronomy', joshua: 'joshua', judges: 'judges', ruth: 'ruth',
  '1 samuel': 'i-samuel', '2 samuel': 'ii-samuel', '1 kings': 'i-kings', '2 kings': 'ii-kings', '1 chronicles': 'i-chronicles', '2 chronicles': 'ii-chronicles',
  ezra: 'ezra', nehemiah: 'nehemiah', esther: 'esther', job: 'job', psalm: 'psalms', psalms: 'psalms', proverbs: 'proverbs', ecclesiastes: 'ecclesiastes',
  'song of solomon': 'song-of-solomon', 'song of songs': 'song-of-solomon', isaiah: 'isaiah', jeremiah: 'jeremiah', lamentations: 'lamentations', ezekiel: 'ezekiel', daniel: 'daniel',
  hosea: 'hosea', joel: 'joel', amos: 'amos', obadiah: 'obadiah', jonah: 'jonah', micah: 'micah', nahum: 'nahum', habakkuk: 'habakkuk', zephaniah: 'zephaniah', haggai: 'haggai', zechariah: 'zechariah', malachi: 'malachi',
  matthew: 'matthew', mark: 'mark', luke: 'luke', john: 'john', acts: 'acts', romans: 'romans', '1 corinthians': 'i-corinthians', '2 corinthians': 'ii-corinthians', galatians: 'galatians', ephesians: 'ephesians',
  philippians: 'philippians', colossians: 'colossians', '1 thessalonians': 'i-thessalonians', '2 thessalonians': 'ii-thessalonians', '1 timothy': 'i-timothy', '2 timothy': 'ii-timothy', titus: 'titus', philemon: 'philemon',
  hebrews: 'hebrews', james: 'james', '1 peter': 'i-peter', '2 peter': 'ii-peter', '1 john': 'i-john', '2 john': 'ii-john', '3 john': 'iii-john', jude: 'jude', revelation: 'revelation-of-john',
};
function parseRef(s) {
  const m = /^\s*([1-3]?\s*[A-Za-z ]+?)\s+(\d+):(\d+)\s*$/.exec(String(s || '').replace(/\(.*\)$/, ''));
  if (!m) return null;
  const book = BOOKS[m[1].trim().toLowerCase().replace(/\s+/g, ' ')];
  return book ? { book, chapter: Number(m[2]), verse: Number(m[3]) } : null;
}

// Corpus access (same shape as build_topics.mjs).
const chapterCache = new Map();
function verseText(lang, book, chapter, verse) {
  const key = `${lang}/${book}/${chapter}`;
  if (!chapterCache.has(key)) {
    const p = join(CORPUS, 'bibles', lang, 'books', book, 'chapters', `${chapter}.json`);
    chapterCache.set(key, existsSync(p) ? json(p).verses : null);
  }
  const vs = chapterCache.get(key);
  if (!vs) return null;
  const hit = vs.find(x => x.verse === verse);
  return hit ? String(hit.text).trim() : null;
}
const vmap = existsSync(VMAP) ? json(VMAP) : {};
const resolveLocal = makeLocalRef({ vmap, corpusDir: CORPUS });

// The photo pool: the loading set (constants/loadingImages.ts), read from the source of truth.
const loadingSrc = readFileSync(join(REPO, 'src/constants/loadingImages.ts'), 'utf8');
const PHOTOS = [...loadingSrc.matchAll(/'(loading-\d{2}\.jpg)'/g)].map(m => m[1]);
if (PHOTOS.length < 10) { console.error('could not read LOADING_IMAGE_FILES'); process.exit(1); }

const latin = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const cjk = (s) => s.replace(/\s+/g, '').length;
const readingMinutes = (lang, text) => Math.max(1, Math.ceil(CJK.has(lang) ? cjk(text) / 300 : latin(text) / 200));
const normalize = (s) => String(s).replace(/[\s　]+/g, ' ').replace(/[“”"«»„]/g, '"').replace(/[‘’]/g, "'").trim();

// ── inputs ───────────────────────────────────────────────────────────────────
const pack = json(BATCH);
if (!/^devotional-weekly-v\d+(-[a-z]+)?$/.test(String(pack.schema))) fail(`unrecognised schema ${pack.schema}`);
const meta = META ? json(META) : {};
const published = PUBLISHED && existsSync(PUBLISHED) ? json(PUBLISHED) : { v: 1, pieces: [] };
const pieces = [...(published.pieces ?? [])];
const seen = new Set(pieces.map(p => p.id));
const articles = [];                                   // { lang, id, article }
const recentPhotos = pieces.slice(-6).map(p => p.photo);

for (const raw of pack.pieces ?? []) {
  const id = String(raw.id ?? '');
  if (!/^w\d{2}-\d{2}-[a-z-]+$/.test(id)) { fail(`${id}: id does not match ^w\\d{2}-\\d{2}-[a-z-]+$`); continue; }
  if (seen.has(id)) { fail(`${id}: already published — ids are immutable and unique`); continue; }
  const ids = (raw.paragraph_ids ?? []).map(String);
  const N = ids.length;
  if (N < 10 || N > 16 || ids.some((x, i) => x !== String(i + 1))) fail(`${id}: paragraph_ids must be contiguous 1…N with 10 ≤ N ≤ 16 (got ${JSON.stringify(ids)})`);
  const verseAfter = String(raw.verse_after ?? '');
  if (!ids.includes(verseAfter)) fail(`${id}: verse_after ${verseAfter} is not a paragraph id`);
  const ref = parseRef(raw.verse_ref);
  if (!ref) { fail(`${id}: cannot parse verse_ref ${JSON.stringify(raw.verse_ref)}`); continue; }
  const m = meta[id] ?? {};
  const photo = m.photo ?? raw.photo ?? PHOTOS[pieces.length % PHOTOS.length];
  if (!PHOTOS.includes(photo)) fail(`${id}: photo ${photo} is not in LOADING_IMAGE_FILES`);
  if (recentPhotos.includes(photo)) warn(`${id}: photo ${photo} repeats one of the last six pieces`);
  recentPhotos.push(photo); if (recentPhotos.length > 6) recentPhotos.shift();

  const title = {}, intro = {}, minutes = {};
  for (const [packLang, lang] of Object.entries(PACK_LANG)) {
    const tr = raw.translations?.[packLang];
    if (!tr) { fail(`${id}: missing language ${lang} (${packLang})`); continue; }
    const t = normalize(tr.title ?? '');
    const i = normalize(m.intro?.[lang] ?? raw.intro?.[lang] ?? tr.intro ?? '');
    if (!t) fail(`${id}/${lang}: empty title`);
    if (!i) fail(`${id}/${lang}: no intro (add it to the pack or the --meta file)`);
    const tLimit = CJK.has(lang) ? 16 : 45, iLimit = CJK.has(lang) ? 20 : 45;
    if ((CJK.has(lang) ? cjk(t) : t.length) > tLimit) warn(`${id}/${lang}: title over ${tLimit} (${t})`);
    if ((CJK.has(lang) ? cjk(i) : i.length) > iLimit) warn(`${id}/${lang}: intro over ${iLimit} (${i})`);
    const paragraphs = ids.map(pid => ({ id: pid, text: normalize(tr.p?.[pid] ?? '') }));
    for (const p of paragraphs) if (!p.text) fail(`${id}/${lang}: paragraph ${p.id} missing`);
    const body = paragraphs.map(p => p.text).join(' ');
    const wc = CJK.has(lang) ? cjk(body) : latin(body);
    if (CJK.has(lang) ? (wc < 600 || wc > 1000) : (wc < 400 || wc > 700)) warn(`${id}/${lang}: length ${wc} outside the ${CJK.has(lang) ? '600–1000 chars' : '400–700 words'} band`);

    // Verse: the app's own text. A MISSING resolution is an error unless an
    // approved override carries the text (the FR Genesis 16:13 / Ostervald case).
    const local = resolveLocal(lang, ref.book, ref.chapter, ref.verse);
    let verse = null, verseSource = VERSE_SOURCE[lang];
    if (local && local !== 'MISSING') { const [c, v] = local.split(':').map(Number); verse = verseText(lang, ref.book, c, v); }
    const override = raw.verse_override?.[lang] ?? m.verse_override?.[lang];
    if (override) {
      if (!override.text || !override.source || override.approved !== true) fail(`${id}/${lang}: verse_override needs text, source and approved: true`);
      else { verse = normalize(override.text); verseSource = override.source; }
    }
    if (!verse) fail(`${id}/${lang}: verse ${raw.verse_ref} does not resolve in the corpus (${local ?? 'no map'})`);
    // The writers quote the CLAUSE the story turns on ("Thou God seest me."),
    // not the whole verse with its narrative frame or the psalm's superscription.
    // Keep their excerpt when it is faithfully inside the app's own text
    // (case, punctuation and spacing aside); otherwise ship the full verse.
    let excerpt = false;
    if (verse && tr.verse) {
      const pack = normalize(tr.verse);
      if (fold(verse).includes(fold(pack))) { verse = pack; excerpt = true; }
      else warn(`${id}/${lang}: pack verse is not inside the corpus verse — shipping the full verse\n      pack:   ${tr.verse}\n      corpus: ${verse}`);
    }

    title[lang] = t; intro[lang] = i; minutes[lang] = readingMinutes(lang, body);
    articles.push({ lang, id, article: { id, n: pieces.length + 1, lang, title: t, intro: i, ref, verse, verseSource, excerpt, verseAfter, paragraphs, minutes: minutes[lang] } });
  }
  pieces.push({ n: pieces.length + 1, id, theme: String(raw.theme ?? ''), photo, ref, title, intro, minutes });
  seen.add(id);
}

for (const w of warnings) console.warn('⚠️  ' + w);
if (errors.length) { for (const e of errors) console.error('✖ ' + e); process.exit(1); }
if (!pieces.length) { console.error('nothing to build'); process.exit(1); }

// ── outputs ──────────────────────────────────────────────────────────────────
const root = join(OUT, 'stories', `v${VERSION}`);
mkdirSync(root, { recursive: true });
const index = { v: Number(VERSION), updated: new Date().toISOString().slice(0, 10), count: pieces.length, cadenceDays: CADENCE_DAYS, pieces };
writeFileSync(join(root, 'index.json'), JSON.stringify(index));
let bytes = Buffer.byteLength(JSON.stringify(index));
for (const { lang, id, article } of articles) {
  mkdirSync(join(root, lang), { recursive: true });
  const s = JSON.stringify(article);
  writeFileSync(join(root, lang, `${id}.json`), s);
  bytes += Buffer.byteLength(s);
}
console.log(`stories/v${VERSION}: ${pieces.length} pieces, ${articles.length} new article files, ${(bytes / 1024).toFixed(1)} KB written to ${root}`);
console.log(`runway for a launch-day reader: ${pieces.length} × ${CADENCE_DAYS} days = ${pieces.length * CADENCE_DAYS} days`);

if (BUNDLE) {
  const floor = pieces.slice(0, BUNDLE_MAX);
  const byLang = {};
  for (const lang of LANGS) {
    byLang[lang] = {};
    for (const p of floor) {
      const a = articles.find(x => x.lang === lang && x.id === p.id)?.article
        ?? (existsSync(join(root, lang, `${p.id}.json`)) ? json(join(root, lang, `${p.id}.json`)) : null);
      if (!a) { console.error(`bundle: no article for ${lang}/${p.id}`); process.exit(1); }
      byLang[lang][p.id] = a;
    }
  }
  const ts = `// AUTO-GENERATED by scripts/build_stories.mjs — do not edit by hand.
// The offline floor of "Her Story" (dev-guide §11d): the first ${floor.length} pieces of
// stories/v${VERSION} so the home card paints on a fresh install with no network.
// The live catalogue is the CDN index; this file only has to exist and be valid.
import type { StoryArticle, StoryIndex } from './stories';

export const STORIES_BUNDLED_INDEX: StoryIndex = ${JSON.stringify({ ...index, count: floor.length, pieces: floor })};

export const STORIES_BUNDLED_ARTICLES: Record<string, Record<string, StoryArticle>> = ${JSON.stringify(byLang)};
`;
  mkdirSync(dirname(BUNDLE), { recursive: true });
  writeFileSync(BUNDLE, ts);
  console.log(`bundled floor: ${floor.length} pieces × ${LANGS.length} languages → ${BUNDLE} (${(Buffer.byteLength(ts) / 1024).toFixed(1)} KB)`);
}
