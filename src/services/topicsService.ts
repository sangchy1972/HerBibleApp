// Topic pages: one CDN fetch per (language, topic), cached forever under the
// path version — the content is immutable by contract, so a page is read from
// AsyncStorage on every later open and never re-fetched. Same posture as the
// quiz bank: bounded fetch, never throws into the UI without a retry path.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOPIC_PAGE_VERSION, topicPageUrl, type TopicPage } from '../constants/topics';
import type { UILanguageCode } from '../state/UILanguageContext';

const FETCH_TIMEOUT_MS = 12_000;
const cacheKey = (lang: string, id: string) => `topics:page:v${TOPIC_PAGE_VERSION}:${lang}:${id}`;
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

export async function fetchTopicPage(lang: UILanguageCode, id: string): Promise<TopicPage> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(topicPageUrl(lang, id), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`topic ${lang}/${id}: HTTP ${res.status}`);
    const json = await res.json() as unknown;
    if (!looksLikePage(json, id)) throw new Error(`topic ${lang}/${id}: malformed`);
    const k = cacheKey(lang, id);
    remember(k, json);
    AsyncStorage.setItem(k, JSON.stringify(json)).catch(() => {});
    return json;
  } finally {
    clearTimeout(timer);
  }
}

// Cache first, network second. Throws only when BOTH fail — the screen shows
// its retry state then.
export async function loadTopicPage(lang: UILanguageCode, id: string): Promise<TopicPage> {
  const cached = await cachedTopicPage(lang, id);
  if (cached) return cached;
  return fetchTopicPage(lang, id);
}

export async function __clearTopicCacheForTest(lang: UILanguageCode, id: string): Promise<void> {
  memory.delete(cacheKey(lang, id));
  try { await AsyncStorage.removeItem(cacheKey(lang, id)); } catch {}
}
