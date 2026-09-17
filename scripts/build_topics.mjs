#!/usr/bin/env node
// TouchPoints (topics) data build — docs/handoff-topic-tags-engineering.md.
//
// Inputs (owner's content workspace + the corpus mirror):
//   <work>/topics.json, tags/<book>.json ×66, related-topics.json, versification-map.json
//   <guides>/topics-<lang>.json ×7           (90 topics × 4–5 questions, refs-only)
//   <corpus>/bibles/<lang>/books/<slug>/chapters/<n>.json   (verse text, 7 languages)
//
// Outputs:
//   src/constants/topicsIndex.ts             161 topics × 7 names + guided flag (bundled in the app)
//   <out>/topics/v<N>/<lang>/<topic>.json    ONE fetch per topic page: title, intro, Q&A with
//                                            verse text inlined, related topics, and the
//                                            topic's verse list (relevance-selected, canonical
//                                            order, adjacent verses merged, ≤ MAX_VERSES)
//
// Coordinates: tags + guide `refs` are KJV; `refs_local` is already converted per
// language; the tag list is converted here with versification-map (MISSING → skip).
//
// Usage:
//   node scripts/build_topics.mjs --work <dir> --guides <dir> --corpus <dir> --out <dir> [--version 2]
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { makeLocalRef } from './lib/local_ref.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1]] : []).filter(Boolean));
const WORK = resolve(args.work ?? '/Users/liwencao/pd-text-corpus-work/_work/topic-tags');
const GUIDES = resolve(args.guides ?? join(WORK, 'touchpoints'));
const CORPUS = resolve(args.corpus ?? '');
const OUT = resolve(args.out ?? 'build/topics');
// Path version of the CDN prefix (topics/v<N>): a re-cut after a release goes to
// the next number together with TOPICS_CDN_BASE — never overwrite shipped keys.
const VERSION = String(args.version ?? '1');
const REPO = resolve(new URL('..', import.meta.url).pathname);
if (!CORPUS || !existsSync(join(CORPUS, 'bibles'))) { console.error('need --corpus <dir containing bibles/>'); process.exit(1); }

const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'];
const MAX_VERSES = 150;
const RELATED_MAX = 6;

const CANON = [
  'genesis', 'exodus', 'leviticus', 'numbers', 'deuteronomy', 'joshua', 'judges', 'ruth', 'i-samuel', 'ii-samuel',
  'i-kings', 'ii-kings', 'i-chronicles', 'ii-chronicles', 'ezra', 'nehemiah', 'esther', 'job', 'psalms', 'proverbs',
  'ecclesiastes', 'song-of-solomon', 'isaiah', 'jeremiah', 'lamentations', 'ezekiel', 'daniel', 'hosea', 'joel', 'amos',
  'obadiah', 'jonah', 'micah', 'nahum', 'habakkuk', 'zephaniah', 'haggai', 'zechariah', 'malachi',
  'matthew', 'mark', 'luke', 'john', 'acts', 'romans', 'i-corinthians', 'ii-corinthians', 'galatians', 'ephesians',
  'philippians', 'colossians', 'i-thessalonians', 'ii-thessalonians', 'i-timothy', 'ii-timothy', 'titus', 'philemon',
  'hebrews', 'james', 'i-peter', 'ii-peter', 'i-john', 'ii-john', 'iii-john', 'jude', 'revelation-of-john',
];
const BOOK_ORDER = new Map(CANON.map((s, i) => [s, i]));

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

// ── inputs ──────────────────────────────────────────────────────────────────
const topicsFile = json(join(WORK, 'topics.json'));
const TOPICS = topicsFile.topics;                       // [{id, names:{en,…}}]
const TOPIC_IDS = new Set(TOPICS.map(t => t.id));
const related = json(join(WORK, 'related-topics.json'));  // id → [{id, shared}]
const vmap = json(join(WORK, 'versification-map.json'));  // lang → book → kjvRef → localRef|MISSING
const tagFiles = readdirSync(join(WORK, 'tags')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
if (tagFiles.length !== 66 || tagFiles.some(s => !BOOK_ORDER.has(s))) throw new Error('tags/ does not match the 66 canonical slugs');
const guides = Object.fromEntries(LANGS.map(l => [l, json(join(GUIDES, `topics-${l}.json`))]));

// ── verse index: topic → [{book, c, v, rank}] ───────────────────────────────
const topicVerses = new Map();
for (const slug of tagFiles) {
  const { verses } = json(join(WORK, 'tags', `${slug}.json`));
  for (const [ref, tags] of Object.entries(verses)) {
    if (!tags.length) continue;
    const [c, v] = ref.split(':').map(Number);
    tags.forEach((topic, rank) => {
      if (!TOPIC_IDS.has(topic)) throw new Error(`unknown topic ${topic} at ${slug} ${ref}`);
      if (!topicVerses.has(topic)) topicVerses.set(topic, []);
      topicVerses.get(topic).push({ book: slug, c, v, rank });
    });
  }
}

// ── corpus access with a chapter cache ──────────────────────────────────────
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

// The map is sparse; lib/local_ref.mjs fills its holes (de/fr psalm titles,
// chapter-boundary moves) so a shifted chapter never quotes the wrong verse.
const resolveLocal = makeLocalRef({ vmap, corpusDir: CORPUS });
function localRef(lang, book, kjvRef) {
  const [c, v] = kjvRef.split(':').map(Number);
  return resolveLocal(lang, book, c, v);
}

const canonKey = (e) => [BOOK_ORDER.get(e.book), e.c, e.v];
const byCanon = (a, b) => { const ka = canonKey(a), kb = canonKey(b); return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2]; };

// Select by relevance (primary tag first, then canonical), display in
// canonical order, merge adjacent verses into ranges, resolve text per language.
function buildVerseList(topic, lang, stats) {
  const all = (topicVerses.get(topic) ?? []).slice().sort((a, b) => a.rank - b.rank || byCanon(a, b));
  const chosen = all.slice(0, MAX_VERSES).sort(byCanon);
  // Every entry carries BOTH numberings: `chapter/from/to` in this language's
  // edition (what the text and the displayed reference use) and `kjv` in
  // canonical KJV numbering (what the Bible reader's `focus` expects — it
  // converts to the active translation itself; passing local numbers there
  // would convert them twice for de/fr).
  const resolved = [];
  for (const e of chosen) {
    const lr = localRef(lang, e.book, `${e.c}:${e.v}`);
    if (lr === 'MISSING') { stats.missingRef++; continue; }
    const [c, v] = lr.split(':').map(Number);
    const text = verseText(lang, e.book, c, v);
    if (!text) { stats.noText++; continue; }
    resolved.push({ book: e.book, chapter: c, verse: v, text, kc: e.c, kv: e.v });
  }
  return mergeRuns(resolved);
}

function mergeRuns(resolved) {
  const merged = [];
  for (const r of resolved) {
    const last = merged[merged.length - 1];
    if (last && last.book === r.book && last.chapter === r.chapter && last.to === r.verse - 1 && last.kjv.chapter === r.kc && last.kjv.to === r.kv - 1) {
      last.to = r.verse; last.kjv.to = r.kv; last.text += ' ' + r.text;
    } else {
      merged.push({ book: r.book, chapter: r.chapter, from: r.verse, to: r.verse, kjv: { chapter: r.kc, from: r.kv, to: r.kv }, text: r.text });
    }
  }
  return merged;
}

const parseRef = (r) => { const m = /^(.+?) (\d+):(\d+)$/.exec(r); if (!m) throw new Error(`bad ref ${r}`); return { book: m[1], c: Number(m[2]), v: Number(m[3]) }; };

// Guide scripture block → entries with text. `refs` (KJV) and `refs_local`
// are index-aligned per the handoff. Consecutive refs in one chapter become
// a range; anything else becomes its own entry (note rides on the first).
function buildScriptures(block, lang, stats) {
  const locals = (block.refs_local ?? block.refs).map(parseRef);
  const kjvs = block.refs.map(parseRef);
  if (locals.length !== kjvs.length) throw new Error(`refs/refs_local length mismatch in ${lang}: ${block.refs.join(',')}`);
  const resolved = [];
  locals.forEach((p, i) => {
    const text = verseText(lang, p.book, p.c, p.v);
    if (!text) { stats.noText++; return; }
    resolved.push({ book: p.book, chapter: p.c, verse: p.v, text, kc: kjvs[i].c, kv: kjvs[i].v });
  });
  const out = mergeRuns(resolved);
  if (out.length && block.note) out[0].note = block.note;
  return out;
}

// ── build ────────────────────────────────────────────────────────────────────
mkdirSync(OUT, { recursive: true });
const stats = { files: 0, bytes: 0, maxBytes: 0, maxFile: '', missingRef: 0, noText: 0 };
const guidedIds = new Set(guides.en.topics.map(t => t.topic));
// Question count per guided topic (4–5) — the home card sums these instead of
// assuming five everywhere.
const questionCounts = Object.fromEntries(guides.en.topics.map(t => [t.topic, t.questions.length]));
const verseCounts = {};

for (const lang of LANGS) {
  const dir = join(OUT, 'topics', `v${VERSION}`, lang);
  mkdirSync(dir, { recursive: true });
  const guideByTopic = new Map(guides[lang].topics.map(t => [t.topic, t]));
  for (const t of TOPICS) {
    const g = guideByTopic.get(t.id) ?? null;
    const verses = buildVerseList(t.id, lang, stats);
    if (lang === 'en') verseCounts[t.id] = verses.length;
    const rel = (g?.related ?? (related[t.id] ?? []).map(r => r.id)).filter(id => TOPIC_IDS.has(id) && id !== t.id).slice(0, RELATED_MAX);
    const page = {
      v: 1, lang, topic: t.id,
      title: g?.title ?? t.names[lang] ?? t.names.en,
      intro: g?.intro ?? null,
      questions: (g?.questions ?? []).map(q => ({
        id: q.id, q: q.q,
        scriptures: q.scriptures.flatMap(s => buildScriptures(s, lang, stats)),
        answer: q.answer, takeaway: q.takeaway,
      })),
      related: rel,
      verses,
    };
    const body = JSON.stringify(page);
    const p = join(dir, `${t.id}.json`);
    writeFileSync(p, body);
    stats.files++; stats.bytes += Buffer.byteLength(body);
    if (Buffer.byteLength(body) > stats.maxBytes) { stats.maxBytes = Buffer.byteLength(body); stats.maxFile = `${lang}/${t.id}`; }
  }
}

// ── the bundled index ────────────────────────────────────────────────────────
const index = TOPICS
  .map(t => ({ id: t.id, names: Object.fromEntries(LANGS.map(l => [l, t.names[l] ?? t.names.en])), guided: guidedIds.has(t.id), questions: questionCounts[t.id] ?? 0, verses: verseCounts[t.id] ?? 0 }))
  .sort((a, b) => a.names.en.localeCompare(b.names.en));
const ts = `// AUTO-GENERATED by scripts/build_topics.mjs — do not edit by hand.
// ${index.length} topics (${index.filter(t => t.guided).length} with question guides), names in 7 languages.
// Topic ids are frozen (docs/handoff-topic-tags-engineering.md); page payloads live on the CDN.
import type { UILanguageCode } from '../state/UILanguageContext';

export interface TopicIndexEntry {
  id: string;
  names: Record<UILanguageCode, string>;
  guided: boolean;
  questions: number;
  verses: number;
}

export const TOPICS_INDEX: readonly TopicIndexEntry[] = ${JSON.stringify(index, null, 1)};
`;
writeFileSync(join(REPO, 'src', 'constants', 'topicsIndex.ts'), ts);

console.log(JSON.stringify({
  ...stats, topics: TOPICS.length, guided: guidedIds.size, langs: LANGS.length,
  avgBytes: Math.round(stats.bytes / stats.files), out: OUT,
}, null, 1));
