#!/usr/bin/env node
// "False Friends" — the KJV word deck (dev-guide §11e).
//
// The content team's deck JSON (generated from their markdown by their own
// build_deck.py, validated by validate_deck.py) is the source; this script
// re-validates it against the APP's KJV text, resolves every anchor reference
// to the reader's book slug, and emits the bundled TypeScript module the app
// reads offline. Never edit the JSON by hand — re-import a new delivery.
//
// Two decks since 2026-09-24 (Deck II, addendum A: docs/handoff-false-friends-
// deck2-addendum.md): both files are schema v2 with an identical shape, ids are
// unique ACROSS decks, and Deck II's `related_other_deck` links resolve to Deck
// I ids — all asserted here. Deck I is read first because the links resolve
// against it.
//
// Usage: node scripts/build_false_friends.mjs [--deck scripts/data/kjv-false-friends-100.json]
//        [--deck2 scripts/data/kjv-false-friends-deck2.json]
//        [--corpus ~/pd-text-corpus-work] [--out src/constants/falseFriendsDeck.ts]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter(Boolean));
const REPO = resolve(new URL('..', import.meta.url).pathname);
const DECK = resolve(args.deck ?? join(REPO, 'scripts/data/kjv-false-friends-100.json'));
const DECK2 = resolve(args.deck2 ?? join(REPO, 'scripts/data/kjv-false-friends-deck2.json'));
const CORPUS = resolve(args.corpus ?? '/Users/liwencao/pd-text-corpus-work');
const OUT = resolve(args.out ?? join(REPO, 'src/constants/falseFriendsDeck.ts'));
const SCHEMA_VERSION = 2;
// Highlight a phrase by design (spec §7.1, addendum §A6): Deck I ghost / tables /
// feebleminded, Deck II wise / wit / person.
const PHRASE_HIGHLIGHTS = new Set(['ghost', 'tables', 'feebleminded', 'wise', 'wit', 'person']);
const DECK_FILES = [
  { path: DECK, id: 'kjv-false-friends' },
  { path: DECK2, id: 'kjv-false-friends-2' },
];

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

const errors = [], warnings = [];
const fail = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const ids = new Set();            // unique across BOTH decks (addendum §A2)
const decksOut = [];
const out = [];                   // every card, Deck I then Deck II
for (const { path, id: deckId } of DECK_FILES) {
const deck = json(path);
if (deck.deck !== deckId) fail(`${path}: deck id ${deck.deck}, expected ${deckId}`);
if (deck.schema_version !== SCHEMA_VERSION) fail(`${deck.deck}: schema_version ${deck.schema_version}, this build reads ${SCHEMA_VERSION}`);
if (!/^\d+\.\d+$/.test(String(deck.version))) fail(`${deck.deck}: version ${deck.version}`);
if (typeof deck.deck_title !== 'string' || !deck.deck_title.trim()) fail(`${deck.deck}: deck_title missing`);
const cards = deck.cards ?? [];
if (deck.card_count !== cards.length) fail(`${deck.deck}: card_count ${deck.card_count} != ${cards.length}`);
if (cards.map(c => c.rank).join(',') !== cards.map((_, i) => i + 1).join(',')) fail(`${deck.deck}: ranks not contiguous 1..n in file order`);
const deckOut = [];
for (const c of cards) {
  const tag = `[${deck.deck} ${c.rank} ${c.card_id}]`;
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
  if (!Array.isArray(c.related_other_deck)) fail(`${tag} related_other_deck missing (schema v2)`);
  const card = {
    id: c.card_id, deck: deck.deck, rank: c.rank, word: c.word, occurrences: String(c.kjv_occurrences), estimate: !!c.count_is_estimate,
    scope: c.sense_scope === 'verse_level' ? 'verse' : 'word',
    ref: c.anchor.ref, book: ref.book, chapter: ref.chapter, verse: ref.verse,
    display: disp, full, fullShown, ranges,
    question: c.quiz.question, modern: c.quiz.option_modern, sense1611: c.quiz.option_1611, correct: c.quiz.correct,
    explanation: c.explanation, bullets: c.sense_1611_bullets, related: c.related ?? [], relatedOtherDeck: c.related_other_deck ?? [], rev: c.content_rev,
  };
  deckOut.push(card);
  out.push(card);
}
decksOut.push({ id: deck.deck, title: deck.deck_title, version: String(deck.version), sourceText: deck.source_text, cards: deckOut });
}
// Same-deck links stay inside the deck; cross-deck links resolve to the OTHER deck (never a rank).
for (const d of decksOut) {
  const own = new Set(d.cards.map(c => c.id));
  for (const c of d.cards) {
    for (const r of c.related) if (!own.has(r)) fail(`[${d.id} ${c.rank} ${c.id}] related id not in this deck: ${r}`);
    for (const r of c.relatedOtherDeck) { if (own.has(r)) fail(`[${d.id} ${c.rank} ${c.id}] related_other_deck points inside its own deck: ${r}`); if (!ids.has(r)) fail(`[${d.id} ${c.rank} ${c.id}] related_other_deck id not found: ${r}`); }
  }
}
if (decksOut.length === 2 && decksOut[0].version !== decksOut[1].version) warn(`deck versions differ: ${decksOut[0].version} vs ${decksOut[1].version}`);
for (const w of warnings) console.warn('⚠️  ' + w);
if (errors.length) { for (const e of errors) console.error('✖ ' + e); process.exit(1); }

const version = decksOut[0].version;
const ts = `// AUTO-GENERATED by scripts/build_false_friends.mjs from scripts/data/kjv-false-friends-100.json + kjv-false-friends-deck2.json — do not edit.
// The KJV False Friends decks (dev-guide §11e): ${decksOut.map(d => `${d.title} ${d.cards.length}`).join(' + ')} cards, content version ${version}, schema ${SCHEMA_VERSION}.
// Every anchor verse was checked against the app's own KJV text at build time; ids are unique across decks.
import type { FalseFriendCard, FalseFriendsDeck } from './falseFriends';

export const FALSE_FRIENDS_DECK_VERSION = ${JSON.stringify(version)};
export const FALSE_FRIENDS_SOURCE_TEXT = ${JSON.stringify(decksOut[0].sourceText)};
export const FALSE_FRIENDS_DECKS: readonly FalseFriendsDeck[] = ${JSON.stringify(decksOut.map(d => ({ id: d.id, title: d.title, cards: d.cards })))};
/** Every card, Deck I first then Deck II — the one list progress, links and the index read. */
export const FALSE_FRIENDS_CARDS: readonly FalseFriendCard[] = FALSE_FRIENDS_DECKS.flatMap(d => d.cards);
`;
writeFileSync(OUT, ts);
console.log(`${out.length} cards in ${decksOut.length} decks (${decksOut.map(d => `${d.id}: ${d.cards.length}`).join(', ')}), version ${version} → ${OUT} (${(Buffer.byteLength(ts) / 1024).toFixed(1)} KB); ${out.filter(c => c.fullShown).length} anchors show the full verse, ${out.filter(c => c.scope === 'verse').length} verse-level, ${out.filter(c => c.relatedOtherDeck.length).length} with cross-deck links`);
