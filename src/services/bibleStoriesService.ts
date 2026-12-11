import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LanguageCode } from '../state/TranslationsContext';
import {
  bibleStoryJsonUrl,
  fallbackEpisode1,
  type BibleStoryEpisode,
} from '../constants/bibleStoriesCatalog';

const EPISODE_CACHE_PREFIX = 'bible-stories:ep:v1:';
const COMPLETED_KEY = 'bible-stories:completed:v1';
const FETCH_TIMEOUT_MS = 10_000;

function episodeCacheKey(lang: LanguageCode, id: string): string {
  return `${EPISODE_CACHE_PREFIX}${lang}:${id}`;
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { signal: ctl.signal });
  } finally {
    clearTimeout(id);
  }
}

function isValidEpisode(p: unknown): p is BibleStoryEpisode {
  const ep = p as Partial<BibleStoryEpisode> | null;
  if (!ep || typeof ep !== 'object') return false;
  if (!Array.isArray(ep.acts) || ep.acts.length < 3) return false;
  if (!ep.acts.every(a => !!a && typeof a === 'object' && Array.isArray((a as { paragraphs?: unknown }).paragraphs))) {
    return false;
  }
  if (!ep.keyVerse || typeof ep.keyVerse !== 'object' || typeof ep.keyVerse.text !== 'string') return false;
  if (!ep.prayer || typeof ep.prayer !== 'object' || typeof ep.prayer.body !== 'string') return false;
  return true;
}

export async function getCachedBibleStory(
  lang: LanguageCode,
  id: string,
): Promise<BibleStoryEpisode | null> {
  try {
    const raw = await AsyncStorage.getItem(episodeCacheKey(lang, id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (isValidEpisode(parsed) && parsed.schema === 'bible-story-v1' && parsed.acts.length === 3) {
      return parsed;
    }
    AsyncStorage.removeItem(episodeCacheKey(lang, id)).catch(() => {});
    return null;
  } catch {
    AsyncStorage.removeItem(episodeCacheKey(lang, id)).catch(() => {});
    return null;
  }
}

export async function loadBibleStoryEpisode(
  lang: LanguageCode,
  id: string,
): Promise<BibleStoryEpisode> {
  const cached = await getCachedBibleStory(lang, id);
  if (cached) return cached;

  try {
    const res = await fetchWithTimeout(bibleStoryJsonUrl(lang, id), FETCH_TIMEOUT_MS);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = (await res.json()) as unknown;
    if (!isValidEpisode(parsed)) {
      throw new Error('Malformed episode JSON');
    }
    AsyncStorage.setItem(episodeCacheKey(lang, id), JSON.stringify(parsed)).catch(() => {});
    return parsed;
  } catch (err) {
    if (id === 'ep01-hagar') return fallbackEpisode1(lang);
    // Fallback to English if a localized file is temporarily unreachable.
    if (lang !== 'en') {
      try {
        const resEn = await fetchWithTimeout(bibleStoryJsonUrl('en', id), FETCH_TIMEOUT_MS);
        if (resEn.ok) {
          const parsedEn = (await resEn.json()) as unknown;
          if (isValidEpisode(parsedEn)) {
            return parsedEn;
          }
        }
      } catch { /* fall through */ }
    }
    throw err;
  }
}

export async function readCompletedBibleStories(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(COMPLETED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveCompletedBibleStories(ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(COMPLETED_KEY, JSON.stringify(ids));
  } catch { /* non-fatal */ }
}
