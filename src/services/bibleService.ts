import AsyncStorage from '@react-native-async-storage/async-storage';
import { localizeBookName } from '../constants/bibleBookNames';
import { CORPUS_COMMIT, CORPUS_CDN_ROOT, CORPUS_FALLBACK_ROOT, EDITIONS_CDN_ROOT } from '../constants/corpus';
import { EDITIONS, editionLang } from '../constants/editions';

// Short cache-bust tag derived from the pinned corpus commit. Bumping the pin
// changes this and forces every device to re-fetch fresh chapters/indexes
// (e.g. after we corrected the zh-Hant/zh-Hans whitespace bug).
const CACHE_TAG = CORPUS_COMMIT.slice(0, 7);

export interface Verse {
  verse: number;
  text: string;
}

export interface Chapter {
  verses: Verse[];
}

export interface BookSummary {
  name: string;
  slug: string;
  chapters: number;
}

export interface TranslationIndex {
  code: string;
  name: string;
  license: string;
  source: string;
  generatedAt: string;
  stats: { books: number; chapters: number; verses: number };
  books: BookSummary[];
}

const indexKey = (code: string) => `bible:idx:${CACHE_TAG}:${code}`;
/** The reader's chapter row — exported so a test can plant one exactly where
 *  `readCachedChapter` looks (personalBanners.test). */
export const chapterCacheKey = (code: string, slug: string, ch: number) => `bible:ch:${CACHE_TAG}:${code}:${slug}:${ch}`;
const downloadStateKey = (code: string) => `bible:dl:${CACHE_TAG}:${code}`;

// Hard ceiling on any single fetch.
//
// React Native's Android OkHttp client ships with connectTimeout/readTimeout/
// writeTimeout ALL set to 0 — i.e. no timeout whatsoever. A socket that opens
// and then stalls (captive portal, dying wifi, carrier throttling) never
// resolves AND never rejects. Every consumer here does
// `.catch(...).finally(() => setLoading(false))`, so a stalled socket means the
// finally never runs: the chapter spinner turns forever, the error state is
// unreachable, and there's no retry. iOS at least degrades after NSURLSession's
// 60s default; Android hangs indefinitely.
//
// featuredPlansService already had this exact fix (and the rationale written
// out) — it was simply never applied here, which is why the Bible reader and
// Gospel & Psalm could hang while plans degraded gracefully.
const BIBLE_NET_TIMEOUT_MS = 12_000;

async function fetchJsonOnce<T>(url: string, timeoutMs: number = BIBLE_NET_TIMEOUT_MS): Promise<T> {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json() as T;
  } finally {
    clearTimeout(id);
  }
}

// Primary → fallback (1.6.1): every corpus read goes to OUR R2 mirror first
// (verses.everlandapps.com — reachable where jsDelivr is not, mainland China
// included); if that fails for any reason the SAME path is retried once
// against jsDelivr. One choke point, so index/chapter/commentary all inherit
// the failover without touching their call sites.
// Each mirrored family on our domain and the jsDelivr root that carries the
// same tree: the pinned corpus (classic editions + commentary) and any modern
// edition that actually ships a jsDelivr mirror (`e.fallback`). R2-only
// editions like `es-ntbt` have no GitHub mirror, so on a transient failure we
// retry the primary URL once instead of hitting a guaranteed 404 on jsDelivr.
const FALLBACK_ROOTS: ReadonlyArray<readonly [string, string]> = [
  [CORPUS_CDN_ROOT, CORPUS_FALLBACK_ROOT],
  ...EDITIONS
    .filter((e): e is typeof e & { fallback: string } => Boolean(e.fallback))
    .map(e => [e.source, e.fallback] as const),
];

async function fetchJson<T>(url: string): Promise<T> {
  try {
    return await fetchJsonOnce<T>(url);
  } catch (e) {
    const pair = FALLBACK_ROOTS.find(([primary]) => url.startsWith(primary));
    const retryMs = Math.round(BIBLE_NET_TIMEOUT_MS / 2);
    if (pair) {
      // The retry gets half the budget: a reader on a weak network should
      // see the Try-again pill in ~18s worst case, not twice the timeout.
      return await fetchJsonOnce<T>(url.replace(pair[0], pair[1]), retryMs);
    }
    if (url.startsWith(EDITIONS_CDN_ROOT)) {
      return await fetchJsonOnce<T>(url, retryMs);
    }
    throw e;
  }
}

export async function fetchTranslationIndex(code: string, baseUrl: string): Promise<TranslationIndex> {
  const key = indexKey(code);
  let data: TranslationIndex | null = null;
  try {
    const cached = await AsyncStorage.getItem(key);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as TranslationIndex;
        if (parsed && Array.isArray(parsed.books)) data = parsed;
      } catch { /* poisoned row — evicted below */ }
      if (!data) await AsyncStorage.removeItem(key).catch(() => {});
    }
  } catch {}
  if (!data) {
    const fetched = await fetchJson<TranslationIndex>(`${baseUrl}/index.json`);
    if (!fetched || !Array.isArray(fetched.books)) {
      throw new Error(`index ${code}: not an index payload`);
    }
    data = fetched;
    // Cache writes are best-effort: a full disk must not turn data we already
    // hold into an error.
    await AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
  }
  // Upstream pd-text-corpus indexes ship English names. Apply on read so cached
  // payloads from earlier sessions also pick up the localized names. `code` is
  // the EDITION id (cache key); names follow its language.
  const lang = editionLang(code);
  return {
    ...data,
    books: data.books.map(b => ({ ...b, name: localizeBookName(lang, b.slug, b.name) })),
  };
}

// Every consumer renders `chapter.verses.map(...)`: a body that parses but is
// not a chapter (an edge error page as JSON, a mis-uploaded file, a cached
// copy of either) used to throw inside render — fatal (review 2026-09-24).
const isChapter = (v: unknown): v is Chapter => Array.isArray((v as Chapter | null)?.verses);

/** The chapter from the reader's cache ONLY — never the network; null when it
 *  is not on disk. The hourly-banner bake reads through this (owner
 *  2026-09-24): it runs inside the Notifee sync and the headless re-bake,
 *  where a fetch has no business and a throw would cancel every trigger, so
 *  this never rejects — a storage read that fails reads as "not cached".
 *  A corrupt row (a killed write, a full disk, the wrong shape) must not make
 *  the chapter unreadable forever — it is dropped so the next fetch is fresh. */
export async function readCachedChapter(code: string, slug: string, chapter: number): Promise<Chapter | null> {
  const key = chapterCacheKey(code, slug, chapter);
  try {
    const cached = await AsyncStorage.getItem(key);
    if (!cached) return null;
    try {
      const parsed: unknown = JSON.parse(cached);
      if (isChapter(parsed)) return parsed;
    } catch { /* poisoned row — evicted below */ }
    await AsyncStorage.removeItem(key).catch(() => {});
  } catch { /* unreadable storage: not cached, the caller decides */ }
  return null;
}

export async function fetchChapter(code: string, baseUrl: string, slug: string, chapter: number): Promise<Chapter> {
  const key = chapterCacheKey(code, slug, chapter);
  // One cache read for the reader and the banner bake, so the two cannot
  // drift: a storage read that throws now falls through to the network
  // instead of failing the chapter (2026-09-24).
  const cached = await readCachedChapter(code, slug, chapter);
  if (cached) return cached;
  const data = await fetchJson<unknown>(`${baseUrl}/books/${slug}/chapters/${chapter}.json`);
  if (!isChapter(data)) throw new Error(`chapter ${code}/${slug}/${chapter}: not a chapter payload`);
  await AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
  return data;
}

// Per-verse commentary chapter. Lives at
//   <cdnRoot>/commentary/<lang>/books/<slug>/chapters/<N>.json
// with the same `{ verses: [{ verse, text }, ...] }` shape as the bible
// JSON, so the same `Chapter` type re-applies. Cached locally under a
// dedicated key prefix so a future invalidation of bible-only data (e.g.
// the zh-Hant whitespace fix) doesn't blow away the commentary cache.
//
// Source priority (tried in order, 404 → next, non-404 error → bail):
//   1. `commentary/en-mh/...` — HerBibleApp's bespoke devotional style
//      (warm, women-friendly, avg 30w/verse). Chapters appear here
//      incrementally as they get written; missing chapters 404.
//   2. `commentary/<lang>/...` — the requested locale, when not `en`.
//      Currently only `en` (Tyndale Open Study Notes) ships on the
//      mirror; future zh/de/fr/es/pt drops will activate here.
//   3. `commentary/en/...` — Tyndale (CC BY-SA 4.0) as the universal
//      last-resort fallback. Every KJV verse has an entry here.
// For an English reader the priority collapses to en-mh → en; for a
// non-English reader it's lang → en-mh → en. The hybrid means
// already-rewritten chapters serve the new style and the long tail
// keeps serving Tyndale until we catch up, all behind one fetch call.
const commentaryKey = (lang: string, slug: string, ch: number) =>
  `bible:commentary:${CACHE_TAG}:${lang}:${slug}:${ch}`;

export async function fetchCommentaryChapter(cdnRoot: string, lang: string, slug: string, chapter: number): Promise<Chapter> {
  const key = commentaryKey(lang, slug, chapter);
  try {
    const cached = await AsyncStorage.getItem(key);
    if (cached) {
      try {
        const parsed: unknown = JSON.parse(cached);
        if (isChapter(parsed)) return parsed;
      } catch { /* poisoned row — evicted below */ }
      await AsyncStorage.removeItem(key).catch(() => {});
    }
  } catch {}
  const data = await fetchCommentaryWithFallback(cdnRoot, lang, slug, chapter);
  if (!isChapter(data)) throw new Error(`commentary ${lang}/${slug}/${chapter}: invalid payload`);
  await AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
  return data;
}

async function fetchCommentaryWithFallback(
  cdnRoot: string, lang: string, slug: string, chapter: number,
): Promise<Chapter> {
  const base = (variant: string) =>
    `${cdnRoot}/commentary/${variant}/books/${slug}/chapters/${chapter}.json`;
  const urls = lang === 'en'
    ? [base('en-mh'), base('en')]
    : [base(lang), base('en-mh'), base('en')];
  let lastErr: string | null = null;
  for (const url of urls) {
    try {
      // Through fetchJson, so commentary inherits the same 12s timeout and
      // the mirror → jsDelivr failover as chapters (a bare fetch here left a
      // hung socket blocking the whole variant chain). Any failure — 404
      // not-yet-written, 5xx, timeout, truncated JSON — falls through to the
      // next variant: en-mh gaps land on Tyndale, a flaky en-mh never blocks en.
      return await fetchJson<Chapter>(url);
    } catch (e) {
      lastErr = `${String(e)} for ${url}`;
      continue;
    }
  }
  throw new Error(`No commentary available — ${lastErr ?? '(unknown)'}`);
}

export interface VerseHit {
  bookSlug: string;
  chapter: number;
  verse: number;
  text: string;
}

// Substring-search every cached chapter for the given translation. Returns
// instantly without touching the network. Used as the fast first pass before
// streaming through uncached chapters.
export async function searchCachedVerses(
  code: string,
  query: string,
  limit = 200,
): Promise<VerseHit[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const prefix = `bible:ch:${CACHE_TAG}:${code}:`;
  const allKeys = await AsyncStorage.getAllKeys();
  const chapterKeys = allKeys.filter(k => k.startsWith(prefix));
  if (chapterKeys.length === 0) return [];
  const pairs = await AsyncStorage.multiGet(chapterKeys);
  const hits: VerseHit[] = [];
  for (const [key, value] of pairs) {
    if (!value) continue;
    let data: unknown;
    try { data = JSON.parse(value); } catch { continue; }
    // A poisoned row (an error page cached as a chapter by an older build):
    // skip it and drop it, as fetchChapter does — one such row used to throw
    // out of the whole search (review 2026-09-24).
    if (!isChapter(data)) { AsyncStorage.removeItem(key).catch(() => {}); continue; }
    const tail = key.slice(prefix.length);
    const sep = tail.lastIndexOf(':');
    const bookSlug = tail.slice(0, sep);
    const chapter = Number(tail.slice(sep + 1));
    if (!Number.isFinite(chapter)) continue;
    for (const v of data.verses) {
      if (v.text.toLowerCase().includes(q)) {
        hits.push({ bookSlug, chapter, verse: v.verse, text: v.text });
        if (hits.length >= limit) return hits;
      }
    }
  }
  return hits;
}

// Streaming cross-Bible search:
//   1. Hit the cached chapters first (instant, returns synchronously-ish)
//   2. Then fetch every uncached chapter in book order, prioritising the
//      user's current book, searching as each chapter arrives
// Calls `onBatch` whenever new hits are ready, calls `onProgress` after each
// chapter so the UI can show "Searching Genesis 12 / 1189 chapters". Aborts
// cleanly when the AbortSignal fires.
export interface SearchProgress {
  done: number;
  total: number;
  currentBook: string;
}

export async function streamingSearchVerses(
  code: string,
  baseUrl: string,
  books: BookSummary[],
  query: string,
  options: {
    onBatch: (hits: VerseHit[]) => void;
    onProgress?: (p: SearchProgress) => void;
    onComplete?: () => void;
    signal: AbortSignal;
    startBookSlug?: string;
  },
): Promise<void> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) { options.onComplete?.(); return; }

  // Phase 1: cache scan.
  const cached = await searchCachedVerses(code, q);
  if (options.signal.aborted) return;
  if (cached.length > 0) options.onBatch(cached);

  // Build the work queue: current book first (if provided), then the rest in
  // canonical order (Genesis → Revelation, which is the order `books` arrives
  // in from the index).
  const ordered: BookSummary[] = [];
  if (options.startBookSlug) {
    const cur = books.find(b => b.slug === options.startBookSlug);
    if (cur) ordered.push(cur);
  }
  for (const b of books) {
    if (b.slug === options.startBookSlug) continue;
    ordered.push(b);
  }

  // Skip whatever we already searched in phase 1.
  const cachedKeyPrefix = `bible:ch:${CACHE_TAG}:${code}:`;
  const cachedSet = new Set(
    (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(cachedKeyPrefix)),
  );

  const total = ordered.reduce((n, b) => n + b.chapters, 0);
  let done = 0;
  let pending: VerseHit[] = [];
  let lastFlush = Date.now();
  const flush = () => {
    if (pending.length === 0) return;
    options.onBatch(pending);
    pending = [];
    lastFlush = Date.now();
  };

  for (const book of ordered) {
    for (let ch = 1; ch <= book.chapters; ch++) {
      if (options.signal.aborted) { flush(); return; }
      done++;
      options.onProgress?.({ done, total, currentBook: book.name });

      const key = `bible:ch:${CACHE_TAG}:${code}:${book.slug}:${ch}`;
      if (cachedSet.has(key)) continue;     // already counted in cached pass

      let data: Chapter;
      try {
        data = await fetchChapter(code, baseUrl, book.slug, ch);
      } catch {
        continue;                           // best-effort: skip transient fetch failures
      }
      if (options.signal.aborted) { flush(); return; }

      for (const v of data.verses) {
        if (v.text.toLowerCase().includes(q)) {
          pending.push({ bookSlug: book.slug, chapter: ch, verse: v.verse, text: v.text });
        }
      }
      if (pending.length > 0 && Date.now() - lastFlush > 350) flush();
    }
  }
  flush();
  options.onComplete?.();
}

export interface DownloadState {
  status: 'none' | 'in-progress' | 'complete';
  fetched: number;
  total: number;
  updatedAt: string;
}

export async function getDownloadState(code: string): Promise<DownloadState> {
  const raw = await AsyncStorage.getItem(downloadStateKey(code));
  if (!raw) return { status: 'none', fetched: 0, total: 0, updatedAt: '' };
  try { return JSON.parse(raw) as DownloadState; } catch { return { status: 'none', fetched: 0, total: 0, updatedAt: '' }; }
}

async function setDownloadState(code: string, state: DownloadState) {
  // Best-effort like the chapter writes: on a full disk this rejected out of
  // downloadFullTranslation and reached TranslationsContext as an unhandled
  // rejection — the chapters that did land stay usable either way (review 2026-09-24).
  await AsyncStorage.setItem(downloadStateKey(code), JSON.stringify(state)).catch(() => {});
}

/**
 * Download every chapter of a translation, in parallel batches.
 * Reports progress via onProgress(fetched, total).
 * Idempotent: skips chapters already in cache.
 */
export async function downloadFullTranslation(
  code: string,
  baseUrl: string,
  onProgress?: (fetched: number, total: number) => void,
  signal?: AbortSignal,
): Promise<DownloadState> {
  const idx = await fetchTranslationIndex(code, baseUrl);
  const tasks: { slug: string; chapter: number }[] = [];
  for (const b of idx.books) {
    for (let c = 1; c <= b.chapters; c++) {
      tasks.push({ slug: b.slug, chapter: c });
    }
  }
  const total = tasks.length;
  let fetched = 0;
  await setDownloadState(code, { status: 'in-progress', fetched: 0, total, updatedAt: new Date().toISOString() });
  if (onProgress) onProgress(0, total);

  const concurrency = 8;
  let cursor = 0;
  let lastReport = 0;

  async function worker() {
    while (true) {
      if (signal?.aborted) return;
      const i = cursor++;
      if (i >= tasks.length) return;
      const t = tasks[i];
      try {
        await fetchChapter(code, baseUrl, t.slug, t.chapter);
        fetched++;   // only a chapter that actually landed counts
      } catch {
        // best effort; will retry next time user runs download
      }
      const now = Date.now();
      if (onProgress && now - lastReport > 120) {
        lastReport = now;
        onProgress(fetched, total);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));

  // 'complete' means every chapter is on disk. A run that lost chapters to
  // the network (flight mode, weak signal) stays 'in-progress' so the next
  // attempt fills the gaps — marking it complete made "offline reading"
  // permanently empty for that language.
  const final: DownloadState = {
    status: signal?.aborted || fetched < total ? 'in-progress' : 'complete',
    fetched,
    total,
    updatedAt: new Date().toISOString(),
  };
  await setDownloadState(code, final);
  if (onProgress) onProgress(fetched, total);
  return final;
}

// Rows keyed under a superseded CACHE_TAG. Every CORPUS_COMMIT bump re-keys the
// four families above and simply abandoned the old rows — 5–8 MB per downloaded
// edition, forever, on a 50 MB store — and `bible:ch:` is deliberately outside
// storageBudget's self-heal (she chose those downloads), so nothing else ever
// reclaimed them. Once per process (PrefetchManager's wave G), ≤100 keys per
// removal so a big sweep never holds the storage thread; never throws, resolves
// to the number of rows removed (review 2026-09-24).
const TAGGED_KEY_RE = /^bible:(?:ch|idx|dl|commentary):([^:]+):/;
let purgeRan = false;
export async function purgeStaleBibleCache(): Promise<number> {
  if (purgeRan) return 0;
  purgeRan = true;
  let removed = 0;
  try {
    const stale = (await AsyncStorage.getAllKeys()).filter(k => {
      const tag = TAGGED_KEY_RE.exec(k)?.[1];
      return tag != null && tag !== CACHE_TAG;
    });
    for (let i = 0; i < stale.length; i += 100) {
      const chunk = stale.slice(i, i + 100);
      await AsyncStorage.multiRemove(chunk);
      removed += chunk.length;
    }
  } catch { /* a failed removal leaves the rest for the next launch */ }
  return removed;
}
