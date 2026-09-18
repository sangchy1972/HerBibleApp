#!/usr/bin/env node
// Original-language lexicon build (owner 2026-09-17) — docs/dev-guide.md §11c.
//
// Inputs (<sources>, all free/attributed — see the acknowledgments in About):
//   kjv.osis.xml           CrossWire KJV 3.1: word-level Strong's + morphology (general public license)
//   TBESH.txt / TBESG.txt  STEPBible brief lexicons: abridged BDB (Hebrew) / corrected Abbott-Smith (Greek), CC BY 4.0
//   BrownDriverBriggs.xml  Open Scriptures BDB (CC BY 4.0 markup, public-domain text)
//   LexicalIndex.xml       Open Scriptures: Strong's number → BDB entry id
//   <corpus>/bibles/en/books/<slug>/chapters/<n>.json   the app's own KJV text (alignment check)
//
// Outputs under <out>/lexicon/v<N>/:
//   kjv/<slug>/<n>.json   per chapter: verses[{ n, w }] — w = segments, plain strings between
//                         tagged tuples [text, "H7225 H853", "TH8804" | "T-NSM N-NSM" | ""];
//                         w = null when the tagged text does not reproduce the app's verse.
//   entry/<id>.json       the popup card: lemma, transliteration, part of speech, gloss, ≤4 senses,
//                         KJV count/verses/OT-NT split, top renderings, first 40 refs with snippets
//   full/<id>.json        the full lexicon entry (BDB / Abbott-Smith) in a tiny markup: <b>, <i>,
//                         <ref r="john 13:35">…</ref>, \n between senses
//   refs/<id>.json        every ref (≤ REFS_CAP) with snippets, for entries with more than 40
//   index.json            [[id, lemma, translit, gloss, count, topRendering]] for the key-number search
//   report.json           counts, alignment misses, ids without a lexicon row
//
// Usage: node scripts/build_lexicon.mjs --sources <dir> --corpus <dir> --out <dir> [--version 1]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { iterateVerses, segmentsText, OSIS_TO_SLUG, decodeEntities } from './lib/osis_kjv.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => a.startsWith('--') ? [a.slice(2), arr[i + 1]] : []).filter(Boolean));
const SRC = resolve(args.sources ?? '/Users/liwencao/pd-text-corpus-work/_work/lexicon/sources');
const CORPUS = resolve(args.corpus ?? '/Users/liwencao/pd-text-corpus-work');
const OUT = resolve(args.out ?? 'build/lexicon');
const VERSION = String(args.version ?? '1');
const ROOT = join(OUT, 'lexicon', `v${VERSION}`);

const ENTRY_REFS = 40;          // refs with snippets inside the card payload
const REFS_CAP = 1500;          // the separate refs file (G3588 "the" alone has ~19k verses)
const SENSES_MAX = 4;
const SENSE_WORDS_MAX = 18;
const SENSES_WORDS_MAX = 60;
const FULL_CHARS_MAX = 12000;
const RENDERINGS_TOP = 8;

const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const words = (s) => s.split(/\s+/).filter(Boolean);
const stripTags = (s) => s.replace(/<[^>]+>/g, '');
const clean = (s) => decodeEntities(stripTags(s)).replace(/\s+/g, ' ').trim();

// ── STEPBible lexicons ───────────────────────────────────────────────────────
// eStrong#  dStrong  uStrong  Hebrew/Greek  Transliteration  Morph  Gloss  Meaning
function readStep(file) {
  const map = new Map();
  for (const line of readFileSync(join(SRC, file), 'utf8').split('\n')) {
    const head = /^([HG])(\d{4,5})([a-zA-Z]?)\t/.exec(line);
    if (!head) continue;
    const [eStrong, dStrong, , lemma, translit, morph, gloss, meaning = ''] = line.split('\t');
    // H1254a / H1254b are BDB's homonyms under one Strong number (the KJV tags
    // carry the plain number): the base id gets the FIRST homonym; a plain row
    // beats a suffixed one; within a number the first dStrong sense (…G) wins.
    const id = head[1] + String(Number(head[2]));
    const homonym = head[3].toLowerCase();                                     // '' | 'a' | 'b' …
    const dSuffix = (dStrong.split(' ')[0] || '').slice(eStrong.length);       // '', 'G', 'H', …
    const rank = (homonym === '' ? 0 : homonym.charCodeAt(0) - 96) * 10 + (dSuffix === '' ? 0 : (dSuffix === 'G' || dSuffix === 'A') ? 1 : 2);
    const prev = map.get(id);
    if (!prev || rank < prev.rank) map.set(id, { rank, lemma: lemma.trim(), translit: translit.trim(), morph: morph.trim(), gloss: gloss.trim(), meaning });
  }
  return map;
}

// STEP morph "H:N-F" / "G:V" / "N:N-M-P" (a name) / "A:V" (Aramaic) → a short
// English part of speech: "noun, feminine", "name, masculine (person)".
const POS = { N: 'noun', V: 'verb', A: 'adjective', ADV: 'adverb', PREP: 'preposition', CONJ: 'conjunction', PRT: 'particle', PRON: 'pronoun', PRO: 'pronoun', INTJ: 'interjection', INTG: 'interrogative', ART: 'article', NUM: 'numeral', D: 'demonstrative', COND: 'conditional particle',
  // v1 shipped these raw ("G846 · p"); the client decodes them (constants/lexicon.ts humanizePos). Mapped here for the next cut.
  P: 'pronoun', S: 'possessive pronoun', T: 'article', R: 'relative pronoun', X: 'indefinite pronoun', Q: 'interrogative pronoun', K: 'correlative pronoun', F: 'reflexive pronoun', C: 'reciprocal pronoun', I: 'interrogative', INJ: 'interjection', RELP: 'relative particle', PART: 'particle' };
const GENDER = { M: 'masculine', F: 'feminine', N: 'neuter', C: 'common', 'M/F': 'masculine or feminine' };
const EXTRA = { P: '(person)', L: '(place)', LG: '(people)', PG: '(people)', T: '(title)', PRI: '(proper, indeclinable)', LI: '(letter)', NUI: '(numeral, indeclinable)', G: '(people)' };
function humanPos(code) {
  const m = /^([HGAN]):([A-Za-z]+)(?:-([A-Z/]*))?(?:-([A-Z]+))?/.exec(code || '');
  if (!m) return code || '';
  const isName = m[1] === 'N';
  const type = m[2].toUpperCase();
  const base = isName && type === 'N' ? 'name' : (POS[type] ?? m[2].toLowerCase());
  const gender = m[3] && GENDER[m[3]] ? `, ${GENDER[m[3]]}` : '';
  const extra = m[4] && EXTRA[m[4]] ? ` ${EXTRA[m[4]]}` : '';
  const aram = m[1] === 'A' ? ' (Aramaic)' : '';
  return `${base}${gender}${extra}${aram}`;
}

// ── senses (the ≤ 60-word card) ──────────────────────────────────────────────
// Over the budget: keep the first n words, then step back to the last clause
// boundary (comma / semicolon) if that leaves at least four words.
function capWords(s, n) {
  const w = words(s);
  if (w.length <= n) return s;
  let head = w.slice(0, n).join(' ');
  const cut = Math.max(head.lastIndexOf(','), head.lastIndexOf(';'));
  if (cut > 0 && words(head.slice(0, cut)).length >= 4) head = head.slice(0, cut);
  return head.replace(/[\s,;:]+$/, '') + '…';
}
function hebrewSenses(meaning, gloss) {
  const out = [];
  for (const raw of meaning.split(/<br\s*\/?>/i)) {
    const m = /^\s*(\d+)\)\s*(.+)$/.exec(clean(raw));
    if (!m) continue;
    const t = capWords(m[2].replace(/\s*[;,.]+$/, ''), SENSE_WORDS_MAX);
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= SENSES_MAX) break;
  }
  return trimBudget(out.length ? out : (gloss ? [gloss] : []));
}
function greekSenses(meaning, gloss) {
  const lines = meaning.split(/<br\s*\/?>/i);
  const out = [];
  for (const raw of lines) {
    const m = /^\s*__(?:([IVX]+)|(\d+))\.\s*(.*)$/.exec(raw.trim());
    if (!m) continue;
    const label = m[1] ?? m[2];
    let body = m[3];
    const bold = /^<b>([^<]+)<\/b>/.exec(body.trim());
    let text;
    if (bold) text = bold[1];
    else text = clean(body.replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')).split(/[:;]|,\s(?=[A-Z<])/)[0];
    text = clean(text).replace(/[\s:;,.]+$/, '');
    if (!text) continue;
    out.push(`${label}. ${capWords(text, SENSE_WORDS_MAX)}`);
    if (out.length >= SENSES_MAX) break;
  }
  if (!out.length) {
    // no numbered senses: the first Latin bold phrase after the headword, else the gloss
    const bolds = [...meaning.matchAll(/<b>([^<]+)<\/b>/g)].map(x => clean(x[1])).filter(t => /[a-zA-Z]/.test(t));
    if (bolds.length) out.push(capWords(bolds[0].replace(/[.;,]+$/, ''), SENSE_WORDS_MAX));
    else if (gloss) out.push(gloss);
  }
  return trimBudget(out);
}
function trimBudget(senses) {
  let n = 0; const out = [];
  for (const s of senses) { const w = words(s).length; if (n + w > SENSES_WORDS_MAX && out.length) break; out.push(s); n += w; }
  return out;
}

// ── full entries → the app's tiny markup ─────────────────────────────────────
const STEP_BOOK = {
  Gen: 'genesis', Exo: 'exodus', Lev: 'leviticus', Num: 'numbers', Deu: 'deuteronomy', Jos: 'joshua', Jdg: 'judges', Rut: 'ruth',
  '1Sa': 'i-samuel', '2Sa': 'ii-samuel', '1Ki': 'i-kings', '2Ki': 'ii-kings', '1Ch': 'i-chronicles', '2Ch': 'ii-chronicles', Ezr: 'ezra',
  Neh: 'nehemiah', Est: 'esther', Job: 'job', Psa: 'psalms', Pro: 'proverbs', Ecc: 'ecclesiastes', Sng: 'song-of-solomon', Isa: 'isaiah',
  Jer: 'jeremiah', Lam: 'lamentations', Ezk: 'ezekiel', Dan: 'daniel', Hos: 'hosea', Jol: 'joel', Amo: 'amos', Oba: 'obadiah', Jon: 'jonah',
  Mic: 'micah', Nam: 'nahum', Hab: 'habakkuk', Zep: 'zephaniah', Hag: 'haggai', Zec: 'zechariah', Mal: 'malachi', Mat: 'matthew', Mrk: 'mark',
  Luk: 'luke', Jhn: 'john', Act: 'acts', Rom: 'romans', '1Co': 'i-corinthians', '2Co': 'ii-corinthians', Gal: 'galatians', Eph: 'ephesians',
  Php: 'philippians', Col: 'colossians', '1Th': 'i-thessalonians', '2Th': 'ii-thessalonians', '1Ti': 'i-timothy', '2Ti': 'ii-timothy',
  Tit: 'titus', Phm: 'philemon', Heb: 'hebrews', Jas: 'james', '1Pe': 'i-peter', '2Pe': 'ii-peter', '1Jn': 'i-john', '2Jn': 'ii-john',
  '3Jn': 'iii-john', Jud: 'jude', Rev: 'revelation-of-john',
};
function refAttr(code) {
  // 'Jhn.13.35' / 'Job.8.12' (OSIS) / '1Co.14.9, 19' → 'john 13:35'
  const m = /^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)/.exec(code.trim());
  if (!m) return null;
  const slug = STEP_BOOK[m[1]] ?? OSIS_TO_SLUG[m[1]];
  return slug ? `${slug} ${m[2]}:${m[3]}` : null;
}
function greekFull(meaning) {
  let s = meaning
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/__(\([a-z]\)|[IVX]+\.|\d+\.)\s*/g, (_, m) => `\n${m} `)
    .replace(/<ref='([^']*)'>([\s\S]*?)<\/ref>/g, (_, code, text) => { const r = refAttr(code); return r ? `<ref r="${r}">${clean(text)}</ref>` : clean(text); })
    .replace(/<\/?(b|i)>/g, m => m.toLowerCase())
    .replace(/<(?!\/?(b|i|ref)\b)[^>]+>/g, '');
  s = tidy(s);
  return s.length > FULL_CHARS_MAX ? s.slice(0, FULL_CHARS_MAX) + '…' : s;
}
const tidy = (s) => decodeEntities(s).replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{2,}/g, '\n').replace(/\n(\d+|[a-z])\.\s*\n/g, '\n$1. ').trim();
function bdbFull(entryXml) {
  let s = entryXml
    .replace(/<status[^>]*>[\s\S]*?<\/status>/g, '')
    .replace(/<page[^>]*\/>/g, '')
    .replace(/<sense n="([^"]+)">/g, (_, n) => `\n${n}. `).replace(/<\/sense>/g, '')
    .replace(/<w[^>]*>([\s\S]*?)<\/w>/g, (_, t) => `<b>${t}</b>`)
    .replace(/<def>([\s\S]*?)<\/def>/g, (_, t) => `<i>${t}</i>`)
    .replace(/<em>([\s\S]*?)<\/em>/g, (_, t) => `<i>${t}</i>`)
    .replace(/<ref r="([^"]*)">([\s\S]*?)<\/ref>/g, (_, code, text) => { const r = refAttr(code); return r ? `<ref r="${r}">${clean(text)}</ref>` : clean(text); })
    .replace(/<(?!\/?(b|i|ref)\b)[^>]+>/g, '');
  s = tidy(s);
  return s.length > FULL_CHARS_MAX ? s.slice(0, FULL_CHARS_MAX) + '…' : s;
}

// ── renderings ───────────────────────────────────────────────────────────────
// The KJV tags whole phrases ("when they were created", "I the LORD"): the
// rendering histogram wants the content word, so function words, pronouns and
// auxiliaries are stripped from BOTH ends, possessives dropped, and a phrase
// still four words long is left out of the count rather than pollute it.
const FUNCTION_WORDS = new Set(('the a an and of to in with for from unto into by upon at as or nor but that which who whom whose his their my thy our your her its ' +
  'i we ye you thou thee he she it they him them me us o not also now then there even so yea ' +
  'is are was were be been am art shall will hath have had hast do did doth dost may might can could should would let ' +
  'against because when therefore behold before toward above all if until after over under through among between out up down off away again ever never no none any every each both such same this these those').split(' '));
function renderingKey(text) {
  const w = text.toLowerCase().replace(/[’']s\b/g, '').replace(/[^a-z\- ]/g, ' ').split(/\s+/).filter(Boolean);
  while (w.length > 1 && FUNCTION_WORDS.has(w[0])) w.shift();
  while (w.length > 1 && FUNCTION_WORDS.has(w[w.length - 1])) w.pop();
  if (w.length === 0 || w.length >= 4) return '';
  if (w.every(x => FUNCTION_WORDS.has(x))) return '';
  return w.join(' ');
}
const PARTICLES = new Set(['H853', 'G3588']);   // untranslatable object marker, the article — never the "meaning" of a phrase

// ── main ─────────────────────────────────────────────────────────────────────
mkdirSync(ROOT, { recursive: true });
const step = new Map([...readStep('TBESH.txt'), ...readStep('TBESG.txt')]);
const lexIndex = readFileSync(join(SRC, 'LexicalIndex.xml'), 'utf8');
const strongToBdb = new Map();
for (const m of lexIndex.matchAll(/<entry id="[^"]+">([\s\S]*?)<\/entry>/g)) {
  const b = /bdb="([^"]+)"/.exec(m[1]); const st = /strong="(\d+)"/.exec(m[1]);
  if (b && st && !strongToBdb.has('H' + Number(st[1]))) strongToBdb.set('H' + Number(st[1]), b[1]);
}
const bdbXml = readFileSync(join(SRC, 'BrownDriverBriggs.xml'), 'utf8');
const bdbEntry = (bdbId) => { const i = bdbXml.indexOf(`<entry id="${bdbId}"`); if (i < 0) return null; return bdbXml.slice(i, bdbXml.indexOf('</entry>', i) + 8); };

const corpusCache = new Map();
function corpusChapter(slug, c) {
  const k = `${slug}/${c}`;
  if (!corpusCache.has(k)) { const p = join(CORPUS, 'bibles', 'en', 'books', slug, 'chapters', `${c}.json`); corpusCache.set(k, existsSync(p) ? json(p).verses : null); }
  return corpusCache.get(k);
}

const stats = new Map();   // id → { count, verses:Set, ot, nt, rend:Map, refs:[[ref, snippet]] }
const statOf = (id) => { let s = stats.get(id); if (!s) { s = { count: 0, verseSet: new Set(), ot: 0, nt: 0, rend: new Map(), refs: [] }; stats.set(id, s); } return s; };
const report = { verses: 0, tagged: 0, untagged: [], appended: [], words: 0, idsWithoutRow: [], idsWithoutFull: 0, bytes: {} };
const chapters = new Map();   // slug/c → { book, chapter, verses:[] }
const NT_START = 'matthew';
let inNT = false;

function snippetFor(segs, id) {
  const parts = []; let marked = false; let markStart = -1;
  for (const s of segs) {
    if (typeof s === 'string') { parts.push(s); continue; }
    if (!marked && s[1].split(' ').includes(id)) { markStart = parts.join('').length; parts.push(`*${s[0]}*`); marked = true; }
    else parts.push(s[0]);
  }
  let text = parts.join('');
  if (markStart < 0) return text.slice(0, 140);
  const from = Math.max(0, markStart - 50); const to = Math.min(text.length, markStart + 75);
  return (from > 0 ? '…' : '') + text.slice(from, to).trim() + (to < text.length ? '…' : '');
}

for (const v of iterateVerses(join(SRC, 'kjv.osis.xml'))) {
  const slug = OSIS_TO_SLUG[v.book];
  if (!slug) throw new Error(`unknown OSIS book ${v.book}`);
  if (slug === NT_START) inNT = true;
  report.verses++;
  const corpus = corpusChapter(slug, v.chapter);
  const cv = corpus?.find(x => x.verse === v.verse)?.text;
  let segs = v.segs;
  const text = segmentsText(segs);
  if (cv == null || cv !== text) {
    if (cv != null && cv.startsWith(text)) { segs = [...segs, cv.slice(text.length)]; report.appended.push(v.osisId); }   // epistle subscriptions
    else { report.untagged.push(v.osisId); segs = null; }
  }
  const key = `${slug}/${v.chapter}`;
  if (!chapters.has(key)) chapters.set(key, { v: Number(VERSION), book: slug, chapter: v.chapter, verses: [] });
  chapters.get(key).verses.push({ n: v.verse, w: segs });
  if (!segs) continue;
  report.tagged++;
  const ref = `${slug} ${v.chapter}:${v.verse}`;
  const seenHere = new Set();
  for (const s of segs) {
    if (typeof s === 'string') continue;
    report.words++;
    const ids = s[1].split(' ');
    const key2 = renderingKey(s[0]);
    for (const id of ids) {
      const st = statOf(id);
      st.count++; if (inNT) st.nt++; else st.ot++;
      if (key2 && !(PARTICLES.has(id) && ids.length > 1)) st.rend.set(key2, (st.rend.get(key2) ?? 0) + 1);
      if (!seenHere.has(id)) { seenHere.add(id); st.verseSet.add(ref); if (st.refs.length < REFS_CAP) st.refs.push([ref, snippetFor(segs, id)]); }
    }
  }
}

// ── write chapters ───────────────────────────────────────────────────────────
let bytesKjv = 0;
for (const ch of chapters.values()) {
  const dir = join(ROOT, 'kjv', ch.book); mkdirSync(dir, { recursive: true });
  const body = JSON.stringify(ch); bytesKjv += Buffer.byteLength(body);
  writeFileSync(join(dir, `${ch.chapter}.json`), body);
}
report.bytes.kjv = bytesKjv; report.chapters = chapters.size;

// ── write entries ────────────────────────────────────────────────────────────
mkdirSync(join(ROOT, 'entry'), { recursive: true }); mkdirSync(join(ROOT, 'full'), { recursive: true }); mkdirSync(join(ROOT, 'refs'), { recursive: true });
let bytesEntry = 0, bytesFull = 0, bytesRefs = 0, nFull = 0, nRefs = 0;
const index = [];
const ids = [...stats.keys()].sort((a, b) => (a[0] === b[0] ? Number(a.slice(1)) - Number(b.slice(1)) : a[0] === 'H' ? -1 : 1));
for (const id of ids) {
  const st = stats.get(id);
  const row = step.get(id);
  const renderings = [...st.rend.entries()].sort((a, b) => b[1] - a[1]).slice(0, RENDERINGS_TOP);
  if (!row) report.idsWithoutRow.push(id);
  const lang = id[0];
  const senses = row ? (lang === 'H' ? hebrewSenses(row.meaning, row.gloss) : greekSenses(row.meaning, row.gloss)) : [];
  let full = '';
  if (lang === 'G' && row) full = greekFull(row.meaning);
  if (lang === 'H') { const b = strongToBdb.get(id); const x = b ? bdbEntry(b) : null; if (x) full = bdbFull(x); }
  const hasFull = full.length > 0;
  if (hasFull) { const body = JSON.stringify({ id, source: lang === 'H' ? 'bdb' : 'abbott-smith', text: full }); bytesFull += Buffer.byteLength(body); nFull++; writeFileSync(join(ROOT, 'full', `${id}.json`), body); }
  else report.idsWithoutFull++;
  const refsTotal = st.verseSet.size;
  if (st.refs.length > ENTRY_REFS) { const body = JSON.stringify({ id, total: refsTotal, truncated: refsTotal > st.refs.length, refs: st.refs }); bytesRefs += Buffer.byteLength(body); nRefs++; writeFileSync(join(ROOT, 'refs', `${id}.json`), body); }
  const entry = {
    v: Number(VERSION), id, lang,
    lemma: row?.lemma ?? null, translit: row?.translit ?? null, pos: row ? humanPos(row.morph) : null, gloss: row?.gloss ?? (renderings[0]?.[0] ?? null),
    senses, source: row ? (lang === 'H' ? 'bdb' : 'abbott-smith') : null, hasFull,
    kjv: { count: st.count, verses: refsTotal, ot: st.ot, nt: st.nt, renderings },
    refs: st.refs.slice(0, ENTRY_REFS), refsTotal, hasRefs: st.refs.length > ENTRY_REFS,
  };
  const body = JSON.stringify(entry); bytesEntry += Buffer.byteLength(body);
  writeFileSync(join(ROOT, 'entry', `${id}.json`), body);
  index.push([id, entry.lemma ?? '', entry.translit ?? '', entry.gloss ?? '', st.count, renderings[0]?.[0] ?? '']);
}
const indexBody = JSON.stringify({ v: Number(VERSION), entries: index });
writeFileSync(join(ROOT, 'index.json'), indexBody);
report.bytes.entry = bytesEntry; report.bytes.full = bytesFull; report.bytes.refs = bytesRefs; report.bytes.index = Buffer.byteLength(indexBody);
report.entries = ids.length; report.fullFiles = nFull; report.refsFiles = nRefs;
report.bytes.total = bytesKjv + bytesEntry + bytesFull + bytesRefs + report.bytes.index;
report.files = chapters.size + ids.length + nFull + nRefs + 1;
writeFileSync(join(ROOT, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, untagged: report.untagged.length, appended: report.appended.length, idsWithoutRow: report.idsWithoutRow.length, out: ROOT }, null, 1));
