// Lexicon data access (dev-guide §11c): chapter tags, entries, full entries,
// occurrence lists and the key-number index — one CDN fetch each, cached
// under the path version (the content is immutable by contract), the same
// posture as topics and the quiz bank. Nothing here throws into the UI
// without a retry path: loaders reject, callers show their retry state.
//
// The durable cache is BOUNDED (storageBudget.ts): the whole lexicon is
// 61.7 MB and Android's AsyncStorage is a 50 MB disk shared with her
// progress. An LRU ledger keeps the lexicon's share at LEXICON_CACHE_BUDGET —
// hundreds of chapters and thousands of entries — and a re-fetch is 5–11 KB.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createCacheBudget, approxBytes } from './storageBudget';
import {
  LEXICON_VERSION, lexiconChapterUrl, lexiconEntryUrl, lexiconFullUrl, lexiconRefsUrl, lexiconIndexUrl,
  type TaggedChapter, type LexiconEntry, type LexiconFull, type LexiconRefs, type LexiconIndex, type LexiconIndexRow,
} from '../constants/lexicon';

const FETCH_TIMEOUT_MS = 12_000;
const KEY_PREFIX = 'lexicon:';
const key = (kind: string, id: string) => `${KEY_PREFIX}${kind}:v${LEXICON_VERSION}:${id}`;
export const LEXICON_CACHE_BUDGET = 8 * 1024 * 1024;
const budget = createCacheBudget(KEY_PREFIX, LEXICON_CACHE_BUDGET);

// Session maps, bounded — AsyncStorage is the durable copy.
const memChapters = new Map<string, TaggedChapter>();
const memEntries = new Map<string, LexiconEntry>();
let memIndex: LexiconIndex | null = null;
const MEMORY_MAX = 60;
function remember<T>(map: Map<string, T>, k: string, v: T): void {
  map.delete(k); map.set(k, v);
  while (map.size > MEMORY_MAX) map.delete(map.keys().next().value as string);
}

async function fetchJson<T>(url: string, check: (x: unknown) => x is T): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`lexicon: HTTP ${res.status} ${url}`);
    const json = await res.json() as unknown;
    if (!check(json)) throw new Error(`lexicon: malformed ${url}`);
    return json;
  } finally { clearTimeout(timer); }
}

async function cached<T>(k: string, url: string, check: (x: unknown) => x is T, mem?: Map<string, T>): Promise<T> {
  const hit = mem?.get(k);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(k);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (check(parsed)) { mem?.set(k, parsed); budget.touch(k); return parsed; }
    }
  } catch { /* fall through to the network */ }
  const json = await fetchJson(url, check);
  if (mem) remember(mem, k, json);
  const s = JSON.stringify(json);
  AsyncStorage.setItem(k, s).then(() => budget.put(k, approxBytes(s))).catch(() => {});
  return json;
}

// Shape checks down to what the screens dereference.
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object';
function isChapter(x: unknown): x is TaggedChapter {
  return isObj(x) && Array.isArray(x.verses) && x.verses.every(v => isObj(v) && typeof v.n === 'number' && (v.w === null || Array.isArray(v.w)));
}
function isEntry(x: unknown): x is LexiconEntry {
  return isObj(x) && typeof x.id === 'string' && Array.isArray(x.senses) && isObj(x.kjv) && Array.isArray(x.refs);
}
const isFull = (x: unknown): x is LexiconFull => isObj(x) && typeof x.id === 'string' && typeof x.text === 'string';
const isRefs = (x: unknown): x is LexiconRefs => isObj(x) && typeof x.id === 'string' && Array.isArray(x.refs);
const isIndex = (x: unknown): x is LexiconIndex => isObj(x) && Array.isArray(x.entries);

export function loadTaggedChapter(slug: string, chapter: number): Promise<TaggedChapter> {
  return cached(key('kjv', `${slug}:${chapter}`), lexiconChapterUrl(slug, chapter), isChapter, memChapters);
}
export function loadLexiconEntry(id: string): Promise<LexiconEntry> {
  return cached(key('entry', id), lexiconEntryUrl(id), isEntry, memEntries);
}
export function loadLexiconFull(id: string): Promise<LexiconFull> {
  return cached(key('full', id), lexiconFullUrl(id), isFull);
}
export function loadLexiconRefs(id: string): Promise<LexiconRefs> {
  return cached(key('refs', id), lexiconRefsUrl(id), isRefs);
}
export async function loadLexiconIndex(): Promise<LexiconIndex> {
  if (memIndex) return memIndex;
  memIndex = await cached(key('index', 'all'), lexiconIndexUrl(), isIndex);
  return memIndex;
}

/** Warm the tags of a chapter she is reading (cheap: ~11 KB, cached forever). */
export function prefetchTaggedChapter(slug: string, chapter: number): void {
  loadTaggedChapter(slug, chapter).catch(() => {});
}

// ── key-number search ────────────────────────────────────────────────────────
// "G3056", "3056", "logos", "λόγος", "love" — number, transliteration, lemma,
// gloss or top KJV rendering; prefix-first, then substring. Pure, tested.
export function searchLexiconIndex(rows: readonly LexiconIndexRow[], query: string, limit = 50): LexiconIndexRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const numeric = /^([hg])?\s*(\d+)$/.exec(q);
  const out: LexiconIndexRow[] = [];
  if (numeric) {
    const n = numeric[2];
    const lang = numeric[1]?.toUpperCase();
    for (const r of rows) {
      const idLang = r[0][0];
      if (lang && idLang !== lang) continue;
      if (r[0].slice(1) === n) out.unshift(r); else if (r[0].slice(1).startsWith(n)) out.push(r);
      if (out.length >= limit * 2) break;
    }
    return out.slice(0, limit);
  }
  const starts: LexiconIndexRow[] = [];
  const contains: LexiconIndexRow[] = [];
  for (const r of rows) {
    const fields = [r[1], r[2], r[3], r[5]].map(s => s.toLowerCase());
    if (fields.some(f => f.startsWith(q))) starts.push(r);
    else if (fields.some(f => f.includes(q))) contains.push(r);
    if (starts.length >= limit) break;
  }
  return [...starts, ...contains].slice(0, limit);
}

export function __resetLexiconForTest(): void { memChapters.clear(); memEntries.clear(); memIndex = null; }
export function __flushLexiconBudgetForTest(): Promise<void> { return budget.flush(); }
