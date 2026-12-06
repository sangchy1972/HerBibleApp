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

export async function getCachedBibleStory(
  lang: LanguageCode,
  id: string,
): Promise<BibleStoryEpisode | null> {
  try {
    const raw = await AsyncStorage.getItem(episodeCacheKey(lang, id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BibleStoryEpisode;
    if (parsed?.schema === 'bible-story-v1' && Array.isArray(parsed.acts) && parsed.acts.length === 3) {
      return parsed;
    }
    return null;
  } catch {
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
    const parsed = (await res.json()) as BibleStoryEpisode;
    if (!parsed || !Array.isArray(parsed.acts) || parsed.acts.length < 3) {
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
          const parsedEn = (await resEn.json()) as BibleStoryEpisode;
          if (parsedEn && Array.isArray(parsedEn.acts) && parsedEn.acts.length >= 3) {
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
