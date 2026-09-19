#!/usr/bin/env node
// "False Friends" — the KJV word deck (dev-guide §11e).
//
// The content team's deck JSON (generated from their markdown by their own
// build_deck.py, validated by validate_deck.py) is the source; this script
// re-validates it against the APP's KJV text, resolves every anchor reference
// to the reader's book slug, and emits the bundled TypeScript module the app
// reads offline. Never edit the JSON by hand — re-import a new delivery.
//
// Usage: node scripts/build_false_friends.mjs [--deck scripts/data/kjv-false-friends-100.json]
//        [--corpus ~/pd-text-corpus-work] [--out src/constants/falseFriendsDeck.ts]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter(Boolean));
const REPO = resolve(new URL('..', import.meta.url).pathname);
const DECK = resolve(args.deck ?? join(REPO, 'scripts/data/kjv-false-friends-100.json'));
const CORPUS = resolve(args.corpus ?? '/Users/liwencao/pd-text-corpus-work');
const OUT = resolve(args.out ?? join(REPO, 'src/constants/falseFriendsDeck.ts'));
const PHRASE_HIGHLIGHTS = new Set(['ghost', 'tables', 'feebleminded']);   // highlight a phrase by design (spec §7.1)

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
  const m = /^\s*([1-3]?\s*[A-Za-z ]+?)\s+(\d+):(\d+)\s*$/.exec(String(s || ''));
  if (!m) return null;
  const book = BOOKS[m[1].trim().toLowerCase().replace(/\s+/g, ' ')];
  return book ? { book, chapter: Number(m[2]), verse: Number(m[3]) } : null;
}
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const chapters = new Map();
function corpusVerse(book, chapter, verse) {
  const k = `${book}/${chapter}`;
  if (!chapters.has(k)) {
    const p = join(CORPUS, 'bibles', 'en', 'books', book, 'chapters', `${chapter}.json`);
    chapters.set(k, existsSync(p) ? json(p).verses : null);
  }
  const vs = chapters.get(k);
  const hit = vs?.find(v => v.verse === verse);
  return hit ? String(hit.text).trim() : null;
}
// The deck normalises apostrophes to ’; the corpus may not. Compare on letters.
const fold = (s) => String(s).replace(/[’‘']/g, "'").replace(/\s+/g, ' ').trim();

const deck = json(DECK);
const errors = [], warnings = [];
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
if (deck.deck !== 'kjv-false-friends') fail(`deck id ${deck.deck}`);
if (!/^\d+\.\d+$/.test(String(deck.version))) fail(`version ${deck.version}`);
const cards = deck.cards ?? [];
if (deck.card_count !== cards.length) fail(`card_count ${deck.card_count} != ${cards.length}`);
if (cards.map(c => c.rank).join(',') !== cards.map((_, i) => i + 1).join(',')) fail('ranks not contiguous 1..n in file order');
const ids = new Set();
const out = [];
for (const c of cards) {
  const tag = `[${c.rank} ${c.card_id}]`;
  if (!/^[a-z0-9-]+$/.test(c.card_id) || ids.has(c.card_id)) fail(`${tag} bad or duplicate card_id`);
  ids.add(c.card_id);
  const ref = parseRef(c.anchor?.ref);
  if (!ref) { fail(`${tag} unparseable ref ${c.anchor?.ref}`); continue; }
  const verse = corpusVerse(ref.book, ref.chapter, ref.verse);
  if (!verse) fail(`${tag} ${c.anchor.ref} not in the corpus`);
  // The app's KJV keeps psalm superscriptions out of the verse text; the deck's
  // KJV folds them in ("A Psalm of David. The Lord is my shepherd…"). The reader's
  // text wins — it is what "show whole verse" and the deep link display.
  let full = c.anchor.full_verse;
  if (verse && fold(verse) !== fold(full)) {
    if (fold(full).endsWith(fold(verse))) { warn(`${tag} ${c.anchor.ref}: deck full_verse carries a superscription; using the app's verse`); full = verse; }
    else fail(`${tag} full_verse differs from the app's KJV at ${c.anchor.ref}\n    deck:   ${full}\n    corpus: ${verse}`);
  }
  if ((c.anchor.display_text === c.anchor.full_verse) !== !!c.anchor.display_is_full_verse) fail(`${tag} display_is_full_verse wrong`);
  const fullShown = c.anchor.display_text === full;
  const disp = c.anchor.display_text;
  const ranges = c.anchor.highlight_ranges ?? [];
  if (!ranges.length) fail(`${tag} no highlight_ranges`);
  const roots = String(c.word).split('/').map(w => w.trim().toLowerCase());
  let last = -1;
  for (const r of ranges) {
    const [s, e] = r;
    if (!(Number.isInteger(s) && Number.isInteger(e) && 0 <= s && s < e && e <= disp.length)) { fail(`${tag} range out of bounds ${JSON.stringify(r)}`); continue; }
    if (s < last) fail(`${tag} ranges not ascending`);
    last = e;
    const seg = disp.slice(s, e).toLowerCase();
    if (!PHRASE_HIGHLIGHTS.has(c.card_id) && !roots.some(root => seg.slice(0, 3) === root.slice(0, 3))) fail(`${tag} highlight ${JSON.stringify(seg)} is not the headword`);
  }
  for (const frag of disp.split('…').map(fold).filter(f => f.length > 4)) {
    if (!fold(full).toLowerCase().includes(frag.toLowerCase())) fail(`${tag} display fragment not in verse: ${frag.slice(0, 40)}`);
  }
  if (!['option_1611', 'option_modern'].includes(c.quiz?.correct)) fail(`${tag} bad quiz.correct`);
  for (const k of ['question', 'option_modern', 'option_1611']) if (!c.quiz?.[k]) fail(`${tag} quiz.${k} missing`);
  if (!Array.isArray(c.sense_1611_bullets) || c.sense_1611_bullets.length < 3 || c.sense_1611_bullets.length > 5) fail(`${tag} bullet count outside 3-5`);
  if (!/^[0-9a-f]{8}$/.test(String(c.content_rev))) fail(`${tag} content_rev`);
  if (/'/.test(disp) || /'/.test(full)) fail(`${tag} straight apostrophe in the anchor`);
  out.push({
    id: c.card_id, rank: c.rank, word: c.word, occurrences: String(c.kjv_occurrences), estimate: !!c.count_is_estimate,
    scope: c.sense_scope === 'verse_level' ? 'verse' : 'word',
    ref: c.anchor.ref, book: ref.book, chapter: ref.chapter, verse: ref.verse,
    display: disp, full, fullShown, ranges,
    question: c.quiz.question, modern: c.quiz.option_modern, sense1611: c.quiz.option_1611, correct: c.quiz.correct,
    explanation: c.explanation, bullets: c.sense_1611_bullets, related: c.related ?? [], rev: c.content_rev,
  });
}
for (const c of out) for (const r of c.related) if (!ids.has(r)) fail(`[${c.rank} ${c.id}] related id not found: ${r}`);
for (const w of warnings) console.warn('⚠️  ' + w);
if (errors.length) { for (const e of errors) console.error('✖ ' + e); process.exit(1); }

const ts = `// AUTO-GENERATED by scripts/build_false_friends.mjs from scripts/data/kjv-false-friends-100.json — do not edit.
// The KJV False Friends deck (dev-guide §11e): ${out.length} cards, deck version ${deck.version}.
// Every anchor verse was checked against the app's own KJV text at build time.
import type { FalseFriendCard } from './falseFriends';

export const FALSE_FRIENDS_DECK_VERSION = ${JSON.stringify(String(deck.version))};
export const FALSE_FRIENDS_SOURCE_TEXT = ${JSON.stringify(deck.source_text)};
export const FALSE_FRIENDS_CARDS: readonly FalseFriendCard[] = ${JSON.stringify(out)};
`;
writeFileSync(OUT, ts);
console.log(`${out.length} cards, deck ${deck.version} → ${OUT} (${(Buffer.byteLength(ts) / 1024).toFixed(1)} KB); ${out.filter(c => c.fullShown).length} anchors show the full verse, ${out.filter(c => c.scope === 'verse').length} verse-level`);
