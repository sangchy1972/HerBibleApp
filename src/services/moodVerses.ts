import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mood } from '../components/MoodEmoji';
import { editionLang, type Edition } from '../constants/editions';
import { englishBookName, localizeBookName } from '../constants/bibleBookNames';
import type { MoodVerseEntry, MoodVersePool } from '../constants/moodVersesData';
import type { UILanguageCode } from '../state/UILanguageContext';
import { fetchChapter } from './bibleService';
import { applyLead, joinVerseTexts, parseCoord } from './moodVerseText';

// The verse behind "How are you feeling today?" (docs/handoff-mood-verses-
// engineering.md). Each mood is a DECK of 100 coordinates dealt once through
// before any repeats: the deck lives on this device (`moodDeck:v1:<mood>`),
// ids are language-independent so switching the Bible edition never reshuffles
// it, and the text is pulled from the corpus for whichever edition she reads —
// the same chapter cache the reader fills. The nine verses the app used to
// hardcode are each mood's -001 card and double as the offline fallback.

export interface DeckState {
  order: string[];
  pos: number;
  lastId: string | null;
  /** 0 = the first deck ever dealt (core verses first); climbs on every re-deal. */
  gen: number;
}

export interface MoodVerseCard {
  entry: MoodVerseEntry;
  /** The coordinates the text came from — the edition's own numbering. */
  refs: readonly string[];
  /** Localised reference for the card, e.g. "Psalm 46:11" / "诗篇 46:10". */
  ref: string;
  text: string;
  deckPos: number;
  deckGen: number;
  /** True when the corpus could not be reached and the bundled -001 text is shown. */
  fallback: boolean;
}

// The pool (~115 KB, 900 entries) is required on first use, not at bundle
// evaluation: the sheet that shows it opens well after launch and the warm-up
// runs 4.6 s in, so the cold start (dev-guide §12) never builds it.
type PoolData = typeof import('../constants/moodVersesData');
let poolData: PoolData | null = null;
function data(): PoolData {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return poolData ?? (poolData = require('../constants/moodVersesData') as PoolData);
}
export function moodPool(mood: Mood): MoodVersePool { return data().MOOD_VERSE_POOLS[mood]; }
export function moodVerseSubtitle(lang: UILanguageCode): string { return data().MOOD_VERSE_SUBTITLE[lang]; }
export function moodIds(): Mood[] { return Object.keys(data().MOOD_VERSE_POOLS) as Mood[]; }

const deckKey = (mood: Mood) => `moodDeck:v${data().MOOD_VERSES_VERSION}:${mood}`;
// How many cards a draw may skip over (a chapter that will not load) before
// it settles for the bundled fallback, and how long she waits in total.
const DRAW_ATTEMPTS = 3;
const DRAW_BUDGET_MS = 6000;

export function shuffle<T>(items: readonly T[], rnd: () => number = Math.random): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Deal a deck. The first one ever (gen 0) leads with the ~20 `core` verses so
 *  a new reader meets the best-known lines first; later decks are a plain
 *  shuffle. The first card is never the card she saw last. */
export function newDeck(mood: Mood, gen: number, lastId: string | null, rnd: () => number = Math.random): DeckState {
  const vs = moodPool(mood).verses;
  const order = gen === 0
    ? [...shuffle(vs.filter(v => v.core), rnd), ...shuffle(vs.filter(v => !v.core), rnd)].map(v => v.id)
    : shuffle(vs, rnd).map(v => v.id);
  if (order.length > 1 && order[0] === lastId) order.push(order.shift() as string);
  return { order, pos: 0, lastId, gen };
}

function isDeck(v: unknown): v is DeckState {
  const d = v as DeckState;
  return !!d && Array.isArray(d.order) && d.order.every(x => typeof x === 'string')
    && new Set(d.order).size === d.order.length
    && Number.isInteger(d.pos) && d.pos >= 0 && Number.isInteger(d.gen) && d.gen >= 0
    && (d.lastId === null || typeof d.lastId === 'string');
}

/** The stored deck, or a fresh gen-0 deck. A deck whose ids no longer all
 *  exist (the pool was re-cut) is re-dealt at the same generation. */
export async function loadDeck(mood: Mood): Promise<DeckState> {
  const ids = new Set(moodPool(mood).verses.map(v => v.id));
  try {
    const raw = await AsyncStorage.getItem(deckKey(mood));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isDeck(parsed)) {
      if (parsed.order.length === ids.size && parsed.order.every(id => ids.has(id))) return parsed;
      return newDeck(mood, parsed.gen, ids.has(parsed.lastId ?? '') ? parsed.lastId : null);
    }
  } catch {}
  return newDeck(mood, 0, null);
}

export function saveDeck(mood: Mood, deck: DeckState): Promise<void> {
  return AsyncStorage.setItem(deckKey(mood), JSON.stringify(deck)).catch(() => {});
}

function entryById(mood: Mood, id: string): MoodVerseEntry | undefined {
  return moodPool(mood).verses.find(v => v.id === id);
}

/** The edition's own coordinates for a card (Luther/Segond Psalms differ). */
export function cardRefs(entry: MoodVerseEntry, edition: Edition): readonly string[] {
  return entry.local?.[edition.id] ?? entry.refs;
}

/** "Psalm 46:10" in the edition's language and numbering; a run reads "4:6-7". */
export function formatMoodRef(edition: Edition, refs: readonly string[]): string {
  const first = parseCoord(refs[0]);
  const last = parseCoord(refs[refs.length - 1]);
  if (!first || !last) return refs[0] ?? '';
  const name = localizeBookName(editionLang(edition.id), first.slug, englishBookName(first.slug));
  const verses = first.verse === last.verse ? `${first.verse}` : `${first.verse}-${last.verse}`;
  return `${name} ${first.chapter}:${verses}`;
}

/** The card's text from the corpus (chapter cache first, CDN otherwise).
 *  Throws when the chapter cannot be loaded or a verse is missing from it. */
export async function resolveCardText(entry: MoodVerseEntry, edition: Edition): Promise<string> {
  const refs = cardRefs(entry, edition);
  const coords = refs.map(parseCoord);
  const head = coords[0];
  if (!head || coords.some(c => !c)) throw new Error(`mood verse ${entry.id}: bad coordinates`);
  const chapter = await fetchChapter(edition.id, edition.source, head.slug, head.chapter);
  const lead = data().MOOD_VERSE_LEAD[edition.id];
  const parts = coords.map((c, i) => {
    const v = chapter.verses.find(x => x.verse === c!.verse);
    if (!v || typeof v.text !== 'string' || !v.text.trim()) throw new Error(`mood verse ${entry.id}: ${refs[i]} missing in ${edition.id}`);
    return applyLead(v.text, lead?.[refs[i]]);
  });
  return joinVerseTexts(parts, edition.id);
}

function withBudget<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('mood verse: out of time')), Math.max(0, ms));
    p.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

/** The bundled -001 card — what she sees when the corpus is unreachable. */
export function fallbackMoodCard(mood: Mood, edition: Edition, deckGen = 0): MoodVerseCard {
  const entry = moodPool(mood).verses[0];
  const refs = cardRefs(entry, edition);
  return {
    entry, refs,
    ref: formatMoodRef(edition, refs),
    text: data().MOOD_VERSE_FALLBACK[mood][edition.id],
    deckPos: -1,
    deckGen,
    fallback: true,
  };
}

/** The next card for a mood. Advances the deck only once a text is actually in
 *  hand; a card whose chapter will not load is skipped (it comes back in the
 *  next deal). When nothing loads inside the budget — offline, most likely —
 *  the bundled -001 verse is shown and the deck stays where it was. */
export async function drawMoodVerse(mood: Mood, edition: Edition, budgetMs = DRAW_BUDGET_MS): Promise<MoodVerseCard> {
  const started = Date.now();
  // The storage read shares the budget: a read that never settles must not
  // leave the sheet without a card (and so without its Continue button).
  let deck: DeckState;
  try { deck = await withBudget(loadDeck(mood), budgetMs); } catch { return fallbackMoodCard(mood, edition); }
  let idx = deck.pos;
  for (let attempt = 0; attempt < DRAW_ATTEMPTS; attempt += 1) {
    // A spent deck — or a tail whose last cards will not load — re-deals, so
    // one dead chapter at position 100 can never pin a mood to the fallback.
    if (idx >= deck.order.length) { deck = newDeck(mood, deck.gen + 1, deck.lastId); idx = 0; }
    const entry = entryById(mood, deck.order[idx]);
    const left = budgetMs - (Date.now() - started);
    if (!entry || left <= 0) break;
    try {
      const text = await withBudget(resolveCardText(entry, edition), left);
      deck = { ...deck, pos: idx + 1, lastId: entry.id };
      await saveDeck(mood, deck);
      warmNext(mood, deck, edition);
      const refs = cardRefs(entry, edition);
      return { entry, refs, ref: formatMoodRef(edition, refs), text, deckPos: idx, deckGen: deck.gen, fallback: false };
    } catch {
      idx += 1;   // skipped; it comes back in the next deal
    }
  }
  return fallbackMoodCard(mood, edition, deck.gen);
}

// After a draw, quietly pull the following card's chapter so tomorrow's is
// instant even on a slow morning connection. Best-effort, never awaited.
function warmNext(mood: Mood, deck: DeckState, edition: Edition): void {
  const id = deck.order[deck.pos];
  const entry = id ? entryById(mood, id) : undefined;
  if (entry) resolveCardText(entry, edition).catch(() => {});
}

/** Launch-time warm-up (PrefetchManager): the next `perMood` cards of every
 *  mood for the edition she reads — at most 18 chapter reads, most of them
 *  cache hits after the first day. Sequential; stops after three failures in
 *  a row so an offline launch costs three quick errors, not eighteen. */
export async function warmMoodVerses(edition: Edition, perMood = 2): Promise<void> {
  let failures = 0;
  for (const mood of moodIds()) {
    let deck = await loadDeck(mood);
    if (deck.pos >= deck.order.length) deck = newDeck(mood, deck.gen + 1, deck.lastId);
    // A deck dealt just now (first launch, a spent one, a re-cut pool) is
    // written down, so the cards warmed here are the cards the draw will use.
    if (deck.pos === 0) await saveDeck(mood, deck);
    for (let i = 0; i < perMood; i += 1) {
      const id = deck.order[deck.pos + i];
      const entry = id ? entryById(mood, id) : undefined;
      if (!entry) continue;
      try { await resolveCardText(entry, edition); failures = 0; } catch { failures += 1; }
      if (failures >= 3) return;
    }
  }
}
