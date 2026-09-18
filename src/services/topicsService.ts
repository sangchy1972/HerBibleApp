// Topic pages: one CDN fetch per (language, topic), cached forever under the
// path version — the content is immutable by contract, so a page is read from
// AsyncStorage on every later open and never re-fetched. Same posture as the
// quiz bank: bounded fetch, never throws into the UI without a retry path.
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOPICS_INDEX, TOPIC_PAGE_VERSION, topicPageUrl, type TopicPage } from '../constants/topics';
import type { UILanguageCode } from '../state/UILanguageContext';

const FETCH_TIMEOUT_MS = 12_000;
const PAGE_PREFIX = `topics:page:v${TOPIC_PAGE_VERSION}:`;
const cacheKey = (lang: string, id: string) => `${PAGE_PREFIX}${lang}:${id}`;
// Session cache, bounded: AsyncStorage is the durable copy; this only spares
// the parse when she hops between a topic and its questions.
const MEMORY_MAX = 40;
const memory = new Map<string, TopicPage>();
function remember(k: string, page: TopicPage): void {
  memory.delete(k);
  memory.set(k, page);
  while (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value as string);
}

// Shape check down to the fields the screens dereference, so a damaged or
// foreign payload is refused at the door instead of throwing mid-render.
function looksLikePage(x: unknown, id: string): x is TopicPage {
  const p = x as TopicPage;
  if (!p || typeof p !== 'object' || p.topic !== id || typeof p.title !== 'string') return false;
  if (!Array.isArray(p.questions) || !Array.isArray(p.verses) || !Array.isArray(p.related)) return false;
  const scriptureOk = (s: unknown) => {
    const v = s as { book?: unknown; chapter?: unknown; from?: unknown; to?: unknown; text?: unknown };
    return !!v && typeof v.book === 'string' && typeof v.chapter === 'number' && typeof v.from === 'number' && typeof v.to === 'number' && typeof v.text === 'string';
  };
  if (!p.verses.every(scriptureOk)) return false;
  return p.questions.every(q => !!q && typeof q.id === 'string' && typeof q.q === 'string' && Array.isArray(q.scriptures) && q.scriptures.every(scriptureOk));
}

export async function cachedTopicPage(lang: UILanguageCode, id: string): Promise<TopicPage | null> {
  const k = cacheKey(lang, id);
  const hit = memory.get(k);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(k);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!looksLikePage(parsed, id)) return null;
    remember(k, parsed);
    return parsed;
  } catch { return null; }
}

// Fetch + validate + store. `keep` also pins the page in the session map —
// right for a page she is about to read, wrong for a background sweep (which
// would evict the pages she IS reading).
async function fetchAndStore(lang: UILanguageCode, id: string, keep: boolean): Promise<TopicPage> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(topicPageUrl(lang, id), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`topic ${lang}/${id}: HTTP ${res.status}`);
    const json = await res.json() as unknown;
    if (!looksLikePage(json, id)) throw new Error(`topic ${lang}/${id}: malformed`);
    const k = cacheKey(lang, id);
    if (keep) remember(k, json);
    await AsyncStorage.setItem(k, JSON.stringify(json)).catch(() => {});
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchTopicPage(lang: UILanguageCode, id: string): Promise<TopicPage> {
  return fetchAndStore(lang, id, true);
}

// Cache first, network second. Throws only when BOTH fail — the screen shows
// its retry state then.
export async function loadTopicPage(lang: UILanguageCode, id: string): Promise<TopicPage> {
  const cached = await cachedTopicPage(lang, id);
  if (cached) return cached;
  return fetchTopicPage(lang, id);
}

// ── Prefetch (owner 2026-09-16: the content must be there before the tap) ───
// Two sweeps, both resumable, both scoped to the path version, both
// storage-only (the session map stays for the pages she is reading):
//   • prefetchTopicPages — a short list: the home card's chips for today and
//     tomorrow (PrefetchManager), a page's related topics (TopicGuideScreen).
//   • prefetchAllTopics — the WHOLE language set (161 × ~25 KB ≈ 4 MB), two
//     at a time, foreground only; a full clean pass stamps DONE so later
//     launches cost one getItem and nothing else. Cut short → the next
//     foreground / launch picks up the missing pages (getAllKeys, once).
//     Only ONE language's set stays on disk (the sweep drops the others).
const doneKey = (lang: string) => `topics:prefetched:v${TOPIC_PAGE_VERSION}:${lang}`;
const SWEEP_CONCURRENCY = 2;
// A dead link must not turn into 161 hanging requests (12 s each) on every
// foreground: the sweep stops after a few consecutive fetch failures and is
// not retried for a while. A backgrounding interruption is not a failure.
const SWEEP_MAX_CONSECUTIVE_FAILURES = 3;
const SWEEP_RETRY_MS = 10 * 60_000;
const inflight = new Map<string, Promise<boolean>>();
const lastNetFailAt = new Map<string, number>();

export async function prefetchTopicPages(lang: UILanguageCode, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    if (AppState.currentState !== 'active') return;
    try {
      if ((await AsyncStorage.getItem(cacheKey(lang, id))) != null) continue;
      await fetchAndStore(lang, id, false);
    } catch { /* the next sweep, or the tap itself, retries */ }
  }
}

/** True once every page of the language is stored. Never throws. */
export function prefetchAllTopics(lang: UILanguageCode, ids: readonly string[] = TOPICS_INDEX.map(t => t.id)): Promise<boolean> {
  const running = inflight.get(lang);
  if (running) return running;
  if (Date.now() - (lastNetFailAt.get(lang) ?? 0) < SWEEP_RETRY_MS) return Promise.resolve(false);
  const p = sweep(lang, ids).finally(() => { inflight.delete(lang); });
  inflight.set(lang, p);
  return p;
}

async function sweep(lang: UILanguageCode, ids: readonly string[]): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(doneKey(lang))) === '1') return true;
    const keys = new Set(await AsyncStorage.getAllKeys());
    // Pages cached under an older path version are dead weight — drop them
    // the first time the new version sweeps.
    // … and so are the pages of OTHER languages: she switched, and every
    // language set is ~4 MB of a 50 MB Android disk shared with her progress
    // (storageBudget.ts). A switch back re-sweeps within 12 s of the launch.
    const mine = `${PAGE_PREFIX}${lang}:`;
    const stale = [...keys].filter(k =>
      (k.startsWith('topics:page:v') && !k.startsWith(mine)) ||
      (k.startsWith('topics:prefetched:') && k !== doneKey(lang)));
    if (stale.length) AsyncStorage.multiRemove(stale).catch(() => {});
    const todo = ids.filter(id => !keys.has(cacheKey(lang, id)));
    let failed = false;
    let netFailures = 0;      // consecutive — reset by any success
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        if (AppState.currentState !== 'active') { failed = true; return; }
        if (netFailures >= SWEEP_MAX_CONSECUTIVE_FAILURES) return;
        const id = todo[next++];
        try { await fetchAndStore(lang, id, false); netFailures = 0; } catch { failed = true; netFailures += 1; }
      }
    };
    await Promise.all(Array.from({ length: SWEEP_CONCURRENCY }, worker));
    if (netFailures >= SWEEP_MAX_CONSECUTIVE_FAILURES) lastNetFailAt.set(lang, Date.now());
    if (!failed) await AsyncStorage.setItem(doneKey(lang), '1').catch(() => {});
    return !failed;
  } catch { return false; }
}

export function __resetTopicsPrefetchForTest(): void { inflight.clear(); lastNetFailAt.clear(); }

export async function __clearTopicCacheForTest(lang: UILanguageCode, id: string): Promise<void> {
  memory.delete(cacheKey(lang, id));
  try { await AsyncStorage.removeItem(cacheKey(lang, id)); } catch {}
}
