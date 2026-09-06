// Topic pages: one CDN fetch per (language, topic), cached forever under the
// path version — the content is immutable by contract, so a page is read from
// AsyncStorage on every later open and never re-fetched. Same posture as the
// quiz bank: bounded fetch, never throws into the UI without a retry path.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOPIC_PAGE_VERSION, topicPageUrl, type TopicPage } from '../constants/topics';
import type { UILanguageCode } from '../state/UILanguageContext';

const FETCH_TIMEOUT_MS = 12_000;
const cacheKey = (lang: string, id: string) => `topics:page:v${TOPIC_PAGE_VERSION}:${lang}:${id}`;
const memory = new Map<string, TopicPage>();

function looksLikePage(x: unknown, id: string): x is TopicPage {
  const p = x as TopicPage;
  return !!p && typeof p === 'object' && p.topic === id && typeof p.title === 'string'
    && Array.isArray(p.questions) && Array.isArray(p.verses) && Array.isArray(p.related);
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
    memory.set(k, parsed);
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
    memory.set(k, json);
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
