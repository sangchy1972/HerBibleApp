// "Her Story" data access (dev-guide §11d): the catalogue index and the
// articles. Three layers, in order — the bundled floor (batch 1, always
// there), the AsyncStorage copy (path-versioned, bounded by a storage budget),
// the CDN. The index is the one key that grows: it is re-fetched at most once
// per local day; articles are immutable and cached forever under the version.
// Nothing here throws into the UI without a retry path.
import { Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  STORIES_VERSION, storyIndexUrl, storyArticleUrl, storyPhotoUrl,
  type StoryIndex, type StoryIndexPiece, type StoryArticle,
} from '../constants/stories';
import { STORIES_BUNDLED_INDEX, STORIES_BUNDLED_ARTICLES } from '../constants/storiesBundled';
import { createCacheBudget, approxBytes } from './storageBudget';
import { logEvent } from './firebase';

const FETCH_TIMEOUT_MS = 12_000;
const KEY_PREFIX = 'stories:';
const INDEX_KEY = `${KEY_PREFIX}index:v${STORIES_VERSION}`;
const INDEX_AT_KEY = `${KEY_PREFIX}index-at:v${STORIES_VERSION}`;      // ymd of the last successful fetch
const articleKey = (lang: string, id: string) => `${KEY_PREFIX}article:v${STORIES_VERSION}:${lang}:${id}`;
const budget = createCacheBudget(KEY_PREFIX, 2 * 1024 * 1024);

// ── shape checks, down to what the screens dereference ───────────────────────
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
const isStrMap = (x: unknown): x is Record<string, string> => isObj(x) && Object.values(x).every(v => typeof v === 'string');
function isRef(x: unknown): x is StoryIndexPiece['ref'] {
  return isObj(x) && typeof x.book === 'string' && typeof x.chapter === 'number' && typeof x.verse === 'number';
}
function isPiece(x: unknown): x is StoryIndexPiece {
  return isObj(x) && typeof x.n === 'number' && typeof x.id === 'string' && typeof x.photo === 'string'
    && isRef(x.ref) && isStrMap(x.title) && isStrMap(x.intro) && isObj(x.minutes);
}
export function isStoryIndex(x: unknown): x is StoryIndex {
  if (!isObj(x) || typeof x.count !== 'number' || !Array.isArray(x.pieces)) return false;
  if (!x.pieces.every(isPiece)) return false;
  // n must be 1…count in order — the cadence maths index by position.
  return x.pieces.length === x.count && (x.pieces as StoryIndexPiece[]).every((p, i) => p.n === i + 1);
}
export function isStoryArticle(x: unknown): x is StoryArticle {
  return isObj(x) && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.verse === 'string'
    && typeof x.verseAfter === 'string' && isRef(x.ref) && Array.isArray(x.paragraphs)
    && x.paragraphs.every(p => isObj(p) && typeof p.id === 'string' && typeof p.text === 'string');
}

async function fetchJson<T>(url: string, check: (x: unknown) => x is T): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`stories: HTTP ${res.status} ${url}`);
    const json = await res.json() as unknown;
    if (!check(json)) throw new Error(`stories: malformed ${url}`);
    return json;
  } finally { clearTimeout(timer); }
}

// ── the index ────────────────────────────────────────────────────────────────
let memIndex: StoryIndex | null = null;

/** The best catalogue on hand without touching the network: memory, then the
 *  stored copy, then the bundled floor. Never rejects. */
export async function cachedStoryIndex(): Promise<StoryIndex> {
  if (memIndex) return memIndex;
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (isStoryIndex(parsed) && parsed.count >= STORIES_BUNDLED_INDEX.count) { memIndex = parsed; budget.touch(INDEX_KEY); return parsed; }
    }
  } catch { /* the floor below */ }
  memIndex = STORIES_BUNDLED_INDEX;
  return memIndex;
}

/** Fetch the catalogue when it has not been fetched today (or `force`).
 *  Resolves to the index in effect afterwards; a failed fetch keeps the old one. */
export async function refreshStoryIndex(todayYmd: string, force = false): Promise<StoryIndex> {
  const have = await cachedStoryIndex();
  try {
    if (!force && (await AsyncStorage.getItem(INDEX_AT_KEY)) === todayYmd) return have;
  } catch { /* fetch anyway */ }
  try {
    const fresh = await fetchJson(storyIndexUrl(), isStoryIndex);
    // The catalogue only grows: a shorter index (a CDN rollback, a stale edge)
    // never takes stories away from a reader who already has them.
    const next = fresh.count >= have.count ? fresh : have;
    memIndex = next;
    const s = JSON.stringify(next);
    AsyncStorage.setItem(INDEX_KEY, s).then(() => budget.put(INDEX_KEY, approxBytes(s))).catch(() => {});
    AsyncStorage.setItem(INDEX_AT_KEY, todayYmd).catch(() => {});
    return next;
  } catch {
    return have;
  }
}

// ── articles ─────────────────────────────────────────────────────────────────
async function articleFrom(lang: string, id: string): Promise<StoryArticle | null> {
  const bundled = STORIES_BUNDLED_ARTICLES[lang]?.[id];
  if (bundled) return bundled;
  const k = articleKey(lang, id);
  try {
    const raw = await AsyncStorage.getItem(k);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (isStoryArticle(parsed)) { budget.touch(k); return parsed; }
    }
  } catch { /* the network */ }
  const json = await fetchJson(storyArticleUrl(lang, id), isStoryArticle);
  const s = JSON.stringify(json);
  AsyncStorage.setItem(k, s).then(() => budget.put(k, approxBytes(s))).catch(() => {});
  return json;
}

/** The article in `lang`; English when that language is missing on the CDN
 *  (a batch published without it) — never a hidden card. Rejects only when
 *  nothing can be loaded, and the screen shows its retry state. */
export async function loadStoryArticle(lang: string, id: string): Promise<StoryArticle> {
  try {
    const a = await articleFrom(lang, id);
    if (a) return a;
  } catch (e) {
    if (lang === 'en') throw e;
  }
  if (lang === 'en') throw new Error(`stories: ${id} unavailable`);
  const en = await articleFrom('en', id);
  if (!en) throw new Error(`stories: ${id} unavailable`);
  try { logEvent('story_lang_fallback', { id, lang }); } catch {}
  return en;
}

/** Warm the article and its photo for a story she is about to see. */
export function prefetchStory(lang: string, piece: StoryIndexPiece): void {
  loadStoryArticle(lang, piece.id).catch(() => {});
  Image.prefetch(storyPhotoUrl(piece.photo)).catch(() => {});
}

export function __resetStoriesForTest(): void { memIndex = null; }
