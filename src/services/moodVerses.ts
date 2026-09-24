import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mood } from '../components/MoodEmoji';
import { editionById, editionLang, isEditionId, type Edition } from '../constants/editions';
import { englishBookName, localizeBookName } from '../constants/bibleBookNames';
import type { MoodVerseEntry, MoodVersePool } from '../constants/moodVersesData';
import type { UILanguageCode } from '../state/UILanguageContext';
import { fetchChapter, readCachedChapter, type Chapter } from './bibleService';
import { applyLead, joinVerseTexts, parseCoord, type VerseCoord } from './moodVerseText';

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
// How many cards a draw may skip over before it settles for the bundled
// fallback, and how long she waits in total. Twelve, not three: a dead network
// fails each fetch at once, so an offline morning can walk down the deck and
// still find a card whose chapter the reader or the warm-up already cached;
// a half-dead socket eats the whole budget on its first card either way.
const DRAW_ATTEMPTS = 12;
const DRAW_BUDGET_MS = 4000;

// One writer per deck at a time. The morning sheet's draw and the launch
// warm-up can overlap (the sheet rises at 1.8 s); without this the warm-up's
// "fresh deck" write could land after the draw's advance and undo it.
const deckLocks = new Map<Mood, Promise<unknown>>();
function withDeckLock<T>(mood: Mood, fn: () => Promise<T>): Promise<T> {
  const prev = deckLocks.get(mood) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  deckLocks.set(mood, run.catch(() => {}));
  return run;
}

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

/** The stored deck, or a freshly dealt one (`dealt: true`): a gen-0 deck when
 *  nothing is stored, or — when the pool was re-cut and ids went missing —
 *  a re-deal at the same generation. Nothing is written here. */
export async function readDeck(mood: Mood): Promise<{ deck: DeckState; dealt: boolean }> {
  const ids = new Set(moodPool(mood).verses.map(v => v.id));
  try {
    const raw = await AsyncStorage.getItem(deckKey(mood));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (isDeck(parsed)) {
      if (parsed.order.length === ids.size && parsed.order.every(id => ids.has(id))) return { deck: parsed, dealt: false };
      return { deck: newDeck(mood, parsed.gen, ids.has(parsed.lastId ?? '') ? parsed.lastId : null), dealt: true };
    }
  } catch {}
  return { deck: newDeck(mood, 0, null), dealt: true };
}

export async function loadDeck(mood: Mood): Promise<DeckState> {
  return (await readDeck(mood)).deck;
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

// The card's coordinates in the edition's numbering, parsed — one chapter, so
// `coords[0]` names it. Shared by the corpus and the cache-only resolvers
// below so the two can never disagree on which chapter a card lives in.
function cardCoords(entry: MoodVerseEntry, edition: Edition): { refs: readonly string[]; coords: VerseCoord[] } {
  const refs = cardRefs(entry, edition);
  const coords = refs.map(parseCoord);
  if (!coords[0] || coords.some(c => !c)) throw new Error(`mood verse ${entry.id}: bad coordinates`);
  return { refs, coords: coords as VerseCoord[] };
}

// The verses picked out of the chapter, lead-fixed and joined (§3 text rules).
function cardTextFrom(chapter: Chapter, entry: MoodVerseEntry, edition: Edition, refs: readonly string[], coords: readonly VerseCoord[]): string {
  const lead = data().MOOD_VERSE_LEAD[edition.id];
  const parts = coords.map((c, i) => {
    const v = chapter.verses.find(x => x.verse === c.verse);
    if (!v || typeof v.text !== 'string' || !v.text.trim()) throw new Error(`mood verse ${entry.id}: ${refs[i]} missing in ${edition.id}`);
    return applyLead(v.text, lead?.[refs[i]]);
  });
  return joinVerseTexts(parts, edition.id);
}

/** The card's text from the corpus (chapter cache first, CDN otherwise).
 *  Throws when the chapter cannot be loaded or a verse is missing from it. */
export async function resolveCardText(entry: MoodVerseEntry, edition: Edition): Promise<string> {
  const { refs, coords } = cardCoords(entry, edition);
  const chapter = await fetchChapter(edition.id, edition.source, coords[0].slug, coords[0].chapter);
  return cardTextFrom(chapter, entry, edition, refs, coords);
}

/** The same text from the reader's chapter cache ONLY — null when the chapter
 *  is not on disk (or the card is malformed). For the hourly-banner bake
 *  (services/personalBanners), which runs inside the Notifee sync and the
 *  headless re-bake, where a fetch has no place. Never throws. */
export async function resolveCardTextCached(entry: MoodVerseEntry, edition: Edition): Promise<string | null> {
  try {
    const { refs, coords } = cardCoords(entry, edition);
    const chapter = await readCachedChapter(edition.id, coords[0].slug, coords[0].chapter);
    return chapter ? cardTextFrom(chapter, entry, edition, refs, coords) : null;
  } catch {
    return null;
  }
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
 *  hand AND the caller still wants it (`wanted` — the sheet may have been
 *  dismissed during a slow fetch; a card she never saw must not be burned);
 *  a card whose chapter will not load is skipped (it comes back in the next
 *  deal). When nothing loads inside the budget the bundled -001 verse is shown
 *  and the deck stays where it was — except that a -001 sitting next in line
 *  is moved to the back, so the first real card is not the one she just saw. */
export function drawMoodVerse(
  mood: Mood, edition: Edition, budgetMs = DRAW_BUDGET_MS, wanted: () => boolean = () => true,
): Promise<MoodVerseCard> {
  // The budget covers the WHOLE draw — the wait for the deck lock (the launch
  // warm-up may hold it) and the two storage writes after the text is in hand,
  // not just the reads inside. Past it the caller gets the bundled card and
  // the late run goes inert: `wanted` is false for it, so it can never advance
  // the deck for a card she did not see.
  let late = false;
  const run = withDeckLock(mood, () => drawLocked(mood, edition, budgetMs, () => !late && wanted()));
  return withBudget(run, budgetMs + 250).catch(() => { late = true; return fallbackMoodCard(mood, edition); });
}

async function drawLocked(mood: Mood, edition: Edition, budgetMs: number, wanted: () => boolean): Promise<MoodVerseCard> {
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
      const refs = cardRefs(entry, edition);
      const card: MoodVerseCard = { entry, refs, ref: formatMoodRef(edition, refs), text, deckPos: idx, deckGen: deck.gen, fallback: false };
      if (!wanted()) return card;
      deck = { ...deck, pos: idx + 1, lastId: entry.id };
      await saveDeck(mood, deck);
      warmNext(mood, deck, edition);
      return card;
    } catch {
      idx += 1;   // skipped; it comes back in the next deal
    }
  }
  const fallbackId = moodPool(mood).verses[0].id;
  if (wanted() && deck.pos < deck.order.length && deck.order[deck.pos] === fallbackId) {
    const order = deck.order.slice();
    order.push(order.splice(deck.pos, 1)[0]);
    await saveDeck(mood, { ...deck, order });
  }
  return fallbackMoodCard(mood, edition, deck.gen);
}

/** She just tapped a face: start pulling that mood's next card now, so the
 *  text is usually in the cache before Save (the input step takes seconds).
 *  Read-only on the deck; a spent deck is left to the draw's own re-deal. */
export function prewarmMoodVerse(mood: Mood, edition: Edition): void {
  readDeck(mood).then(({ deck }) => {
    const entry = deck.pos < deck.order.length ? entryById(mood, deck.order[deck.pos]) : undefined;
    if (entry) return resolveCardText(entry, edition).then(() => undefined);
    return undefined;
  }).catch(() => {});
}

/** A verse she was shown earlier (stored on the day's mood entry): the text
 *  again for the day sheet, from the chapter cache when it is there and the
 *  corpus otherwise; the bundled text for a -001 card; null when the pool no
 *  longer has the id or the edition is unknown. */
export async function loadMoodVerseText(mood: Mood, verse: { id: string; edition: string }): Promise<string | null> {
  const entry = entryById(mood, verse.id);
  if (!entry || !isEditionId(verse.edition)) return null;
  const edition = editionById(verse.edition);
  try { return await resolveCardText(entry, edition); } catch {
    return entry.id === moodPool(mood).verses[0].id ? data().MOOD_VERSE_FALLBACK[mood][edition.id] : null;
  }
}

// After a draw, quietly pull the following card's chapter so tomorrow's is
// instant even on a slow morning connection. Best-effort, never awaited.
function warmNext(mood: Mood, deck: DeckState, edition: Edition): void {
  const id = deck.order[deck.pos];
  const entry = id ? entryById(mood, id) : undefined;
  if (entry) resolveCardText(entry, edition).catch(() => {});
}

/** Launch-time warm-up (PrefetchManager): the next card of every mood for the
 *  edition she reads — at most nine chapter reads, cache hits after the first
 *  day (each draw already warms the card after it, so one is enough here).
 *  Sequential; stops after three failures in a row so an offline launch costs
 *  three quick errors, not nine. */
export async function warmMoodVerses(edition: Edition, perMood = 1): Promise<void> {
  let failures = 0;
  for (const mood of moodIds()) {
    // A deck dealt just now (first launch, a spent one, a re-cut pool) is
    // written down, so the cards warmed here are the cards the draw will use;
    // a stored deck is not rewritten (that used to cost nine identical writes
    // per launch — resource review 2026-09-24). Under the deck lock, so a
    // draw in flight for this mood is never undone.
    const deck = await withDeckLock(mood, async () => {
      let { deck: d, dealt } = await readDeck(mood);
      if (d.pos >= d.order.length) { d = newDeck(mood, d.gen + 1, d.lastId); dealt = true; }
      if (dealt) await saveDeck(mood, d);
      return d;
    });
    for (let i = 0; i < perMood; i += 1) {
      const id = deck.order[deck.pos + i];
      const entry = id ? entryById(mood, id) : undefined;
      if (!entry) continue;
      try { await resolveCardText(entry, edition); failures = 0; } catch { failures += 1; }
      if (failures >= 3) return;
    }
  }
}
