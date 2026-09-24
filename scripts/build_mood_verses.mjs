#!/usr/bin/env node
// Builds src/constants/moodVersesData.ts from the writers' mood-verse pool
// (docs/handoff-mood-verses-engineering.md): 9 moods × 100 verses, one card
// per pick, never a repeat inside a deck.
//
//   node scripts/build_mood_verses.mjs [pool.json] [corpus bibles dir]
//
// Defaults: data/mood-verses.json (the writers' pool, checked in) and
// ~/pd-text-corpus-work/bibles (the checkout the CDN was uploaded from).
//
// The pool stores COORDINATES only; the app pulls the text per edition from
// the corpus at run time. This script therefore proves the acceptance list
// before anything ships: every id unique, 100 per mood, 1–3 consecutive
// verses, every topic in the Topics index, every one of the 900 × 11 texts
// resolvable, and — after the §3.2 lead fixes and §3.3 cleanup — no card that
// still starts with a Psalm title. It also bakes the offline fallback: each
// mood's -001 verse text in all 11 editions (the nine verses the app used to
// hardcode, now in the editions' own wording instead of NIV's).

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { TOPICS_INDEX } from '../src/constants/topicsIndex.ts';
import { CANONICAL_BOOK_SLUGS } from '../src/constants/bibleBookNames.ts';
import { applyLead, joinVerseTexts, parseCoord } from '../src/services/moodVerseText.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const poolPath = process.argv[2] ?? path.join(here, '../data/mood-verses.json');
const corpusDir = process.argv[3] ?? path.join(os.homedir(), 'pd-text-corpus-work/bibles');
const outPath = path.join(here, '../src/constants/moodVersesData.ts');

const MOODS = ['angry', 'weak', 'anxious', 'fearful', 'faithful', 'sad', 'calm', 'happy', 'blessed'];
const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'];
const PER_MOOD = 100;

const pool = JSON.parse(fs.readFileSync(poolPath, 'utf8'));
const topicIds = new Set(TOPICS_INDEX.map(t => t.id));
const slugs = new Set(CANONICAL_BOOK_SLUGS);
// editions.ts pulls in ./corpus without an extension, which Node's ESM loader
// refuses, so the edition list is read off the source text instead.
const editionsSrc = fs.readFileSync(path.join(here, '../src/constants/editions.ts'), 'utf8');
const editions = [...editionsSrc.matchAll(/^\s+(?:classic|modern)\('([a-zA-Z-]+)'/gm)].map(m => m[1]);
if (editions.length !== 11) { console.error(`editions.ts: found ${editions.length} editions, expected 11`); process.exit(1); }
const problems = [];
const fail = (msg) => problems.push(msg);

// ── Shape ───────────────────────────────────────────────────────────────────
if (pool.v !== 1) fail(`pool.v is ${pool.v}, expected 1`);
for (const ed of editions) if (!pool.versions.includes(ed)) fail(`pool has no version ${ed}`);
for (const ed of pool.versions) if (!editions.includes(ed)) fail(`pool version ${ed} is not an app edition`);
for (const l of LANGS) if (!pool.ui?.subtitle?.[l]) fail(`ui.subtitle missing ${l}`);
for (const m of MOODS) if (!pool.moods[m]) fail(`mood ${m} missing`);
for (const m of Object.keys(pool.moods)) if (!MOODS.includes(m)) fail(`unknown mood ${m}`);

const seen = new Set();
for (const m of MOODS) {
  const p = pool.moods[m];
  if (!p) continue;
  for (const l of LANGS) if (!p.title?.[l]) fail(`${m}.title missing ${l}`);
  for (const t of p.topics ?? []) if (!topicIds.has(t)) fail(`${m}.topics: ${t} not in Topics index`);
  if (p.verses.length !== PER_MOOD) fail(`${m}: ${p.verses.length} verses, expected ${PER_MOOD}`);
  const core = p.verses.filter(v => v.core).length;
  if (core < 15 || core > 30) fail(`${m}: ${core} core verses (expected ~20)`);
  if (p.verses[0]?.id !== `${m}-001`) fail(`${m}: first entry is ${p.verses[0]?.id}`);
  for (const v of p.verses) {
    if (seen.has(v.id)) fail(`duplicate id ${v.id}`);
    seen.add(v.id);
    if (!topicIds.has(v.topic)) fail(`${v.id}: topic ${v.topic} not in Topics index`);
    checkRun(v.id, 'refs', v.refs);
    for (const [ed, refs] of Object.entries(v.local ?? {})) {
      if (!editions.includes(ed)) fail(`${v.id}: local override for unknown edition ${ed}`);
      checkRun(v.id, `local.${ed}`, refs);
      if (refs.length !== v.refs.length) fail(`${v.id}: local.${ed} has ${refs.length} refs vs ${v.refs.length}`);
    }
  }
}
function checkRun(id, label, refs) {
  if (!Array.isArray(refs) || refs.length < 1 || refs.length > 3) { fail(`${id}: ${label} must hold 1–3 refs`); return; }
  const coords = refs.map(parseCoord);
  if (coords.some(c => !c)) { fail(`${id}: ${label} has an unparsable ref`); return; }
  for (const c of coords) if (!slugs.has(c.slug)) fail(`${id}: ${label} unknown book ${c.slug}`);
  for (let i = 1; i < coords.length; i += 1) {
    const a = coords[i - 1]; const b = coords[i];
    if (a.slug !== b.slug || a.chapter !== b.chapter || b.verse !== a.verse + 1) fail(`${id}: ${label} is not consecutive`);
  }
}

// ── Texts ───────────────────────────────────────────────────────────────────
const chapterCache = new Map();
function chapter(ed, slug, ch) {
  const key = `${ed}/${slug}/${ch}`;
  if (!chapterCache.has(key)) {
    const f = path.join(corpusDir, ed, 'books', slug, 'chapters', `${ch}.json`);
    chapterCache.set(key, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);
  }
  return chapterCache.get(key);
}
function verseText(ed, ref) {
  const c = parseCoord(ref);
  const data = c && chapter(ed, c.slug, c.chapter);
  const v = data?.verses?.find(x => x.verse === c.verse);
  return typeof v?.text === 'string' && v.text.trim() ? v.text : null;
}
// A card that still opens with a title the fixes should have removed: a
// bracketed 和合本 heading, a Luther/Segond/RV/Livre superscription, a Hebrew
// letter, or RV1909's all-caps chapter-opening word (the divine names are
// legitimately capitalised anywhere, so they are not a leak).
const TITLE_LEAK = /^(?:（|Ein (?:Psalm|Lied|Gebet|Dankpsalm|gülden)|Eine Unterweisung|Psaume|Cantique|Salmo|Al Músico|Oração|Aine\.|NUN\.|(?!LORD\b|GOD\b|SEÑOR\b|SENHOR\b|HERR\b|GOTT\b|DIEU\b)[A-ZÁÉÍÓÚÑ]{3,} )/u;

function cardText(ed, entry) {
  const refs = entry.local?.[ed] ?? entry.refs;
  const parts = [];
  for (const r of refs) {
    const raw = verseText(ed, r);
    if (raw == null) return null;
    parts.push(applyLead(raw, pool.lead?.[ed]?.[r]));
  }
  return joinVerseTexts(parts, ed);
}

let resolved = 0;
const fallback = {};
const usedLead = new Set();
for (const m of MOODS) {
  const p = pool.moods[m];
  if (!p) continue;
  fallback[m] = {};
  for (const v of p.verses) {
    for (const ed of editions) {
      const refs = v.local?.[ed] ?? v.refs;
      for (const r of refs) if (pool.lead?.[ed]?.[r]) usedLead.add(`${ed} ${r}`);
      const text = cardText(ed, v);
      if (text == null) { fail(`${v.id}: no text in ${ed}`); continue; }
      resolved += 1;
      if (TITLE_LEAK.test(text)) fail(`${v.id} [${ed}] still opens with a title: "${text.slice(0, 40)}"`);
      if (v.id === `${m}-001`) fallback[m][ed] = text;
    }
  }
}
for (const [ed, table] of Object.entries(pool.lead ?? {})) {
  for (const r of Object.keys(table)) if (!usedLead.has(`${ed} ${r}`)) console.warn(`  note: lead ${ed} ${r} is never used`);
}

if (problems.length) {
  console.error(`✗ ${problems.length} problem(s):`);
  for (const p of problems.slice(0, 60)) console.error('  - ' + p);
  process.exit(1);
}

// ── Emit ────────────────────────────────────────────────────────────────────
const q = (s) => JSON.stringify(s);
const langRecord = (obj) => '{ ' + LANGS.map(l => `${q(l)}: ${q(obj[l])}`).join(', ') + ' }';
const lines = [];
lines.push(`// AUTO-GENERATED by scripts/build_mood_verses.mjs from ${path.basename(poolPath)} (pool generated ${pool.generated}) — do not edit by hand.`);
lines.push(`// ${MOODS.length} moods × ${PER_MOOD} verses, coordinates in ${pool.coordinates}; ${resolved} texts verified against the local corpus.`);
lines.push(`import type { Mood } from '../components/MoodEmoji';`);
lines.push(`import type { EditionId } from './editions';`);
lines.push(`import type { UILanguageCode } from '../state/UILanguageContext';`);
lines.push('');
lines.push(`export const MOOD_VERSES_VERSION = ${pool.v};`);
lines.push('');
lines.push(`export interface MoodVerseEntry {`);
lines.push(`  id: string;`);
lines.push(`  /** Canonical (KJV) coordinates, 1–3 consecutive verses of one chapter. */`);
lines.push(`  refs: readonly string[];`);
lines.push(`  /** Topics-index id for the "go deeper" link. */`);
lines.push(`  topic: string;`);
lines.push(`  /** ~20 per mood; a fresh deck deals these first. */`);
lines.push(`  core: boolean;`);
lines.push(`  /** Editions whose numbering differs from KJV here (Luther / Segond Psalms…), pre-converted. */`);
lines.push(`  local?: Readonly<Partial<Record<EditionId, readonly string[]>>>;`);
lines.push(`}`);
lines.push('');
lines.push(`export interface MoodVersePool {`);
lines.push(`  title: Readonly<Record<UILanguageCode, string>>;`);
lines.push(`  topics: readonly string[];`);
lines.push(`  verses: readonly MoodVerseEntry[];`);
lines.push(`}`);
lines.push('');
lines.push(`export const MOOD_VERSE_SUBTITLE: Readonly<Record<UILanguageCode, string>> = ${langRecord(pool.ui.subtitle)};`);
lines.push('');
lines.push(`export const MOOD_VERSE_POOLS: Readonly<Record<Mood, MoodVersePool>> = {`);
for (const m of MOODS) {
  const p = pool.moods[m];
  lines.push(`  ${m}: {`);
  lines.push(`    title: ${langRecord(p.title)},`);
  lines.push(`    topics: ${q(p.topics)},`);
  lines.push(`    verses: [`);
  for (const v of p.verses) {
    const local = v.local ? `, local: ${q(v.local)}` : '';
    lines.push(`      { id: ${q(v.id)}, refs: ${q(v.refs)}, topic: ${q(v.topic)}, core: ${v.core ? 'true' : 'false'}${local} },`);
  }
  lines.push(`    ],`);
  lines.push(`  },`);
}
lines.push(`};`);
lines.push('');
lines.push(`/** §3.2 — per edition, per LOCAL coordinate: [prefix to drop, replacement]. */`);
lines.push(`export const MOOD_VERSE_LEAD: Readonly<Partial<Record<EditionId, Readonly<Record<string, readonly [string, string]>>>>> = {`);
for (const ed of editions) {
  const table = pool.lead?.[ed];
  if (!table) continue;
  lines.push(`  ${q(ed)}: {`);
  for (const [r, fix] of Object.entries(table)) lines.push(`    ${q(r)}: ${q(fix)},`);
  lines.push(`  },`);
}
lines.push(`};`);
lines.push('');
lines.push(`/** Offline fallback: each mood's -001 verse, card-ready, in every edition. */`);
lines.push(`export const MOOD_VERSE_FALLBACK: Readonly<Record<Mood, Readonly<Record<EditionId, string>>>> = {`);
for (const m of MOODS) {
  lines.push(`  ${m}: {`);
  for (const ed of editions) lines.push(`    ${q(ed)}: ${q(fallback[m][ed])},`);
  lines.push(`  },`);
}
lines.push(`};`);
lines.push('');
fs.writeFileSync(outPath, lines.join('\n'));
const kb = Math.round(fs.statSync(outPath).size / 1024);
console.log(`✓ ${MOODS.length} moods × ${PER_MOOD}, ${resolved} texts resolved in ${editions.length} editions, ${Object.keys(pool.lead ?? {}).length} lead tables → ${path.relative(process.cwd(), outPath)} (${kb} KB)`);
