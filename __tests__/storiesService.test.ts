// "Her Story" data access (dev-guide §11d): the shape guards, the bundled
// floor, the grow-only index rule and the English fallback.

jest.mock('react-native', () => ({
  Image: { prefetch: jest.fn(async () => true) },
  Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
}));
jest.mock('../src/services/firebase', () => ({ logEvent: jest.fn(), recordError: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent } from '../src/services/firebase';
import {
  isStoryIndex, isStoryArticle, cachedStoryIndex, refreshStoryIndex, loadStoryArticle, __resetStoriesForTest,
} from '../src/services/storiesService';
import { STORIES_BUNDLED_INDEX, STORIES_BUNDLED_ARTICLES } from '../src/constants/storiesBundled';
import type { StoryIndex } from '../src/constants/stories';

type Stub = typeof AsyncStorage & { __store: Map<string, string> };
const store = (AsyncStorage as Stub).__store;

const piece = (n: number, id: string) => ({
  n, id, theme: 't', photo: 'loading-01.jpg', ref: { book: 'psalms', chapter: 46, verse: 1 },
  title: { en: `T${n}` }, intro: { en: `I${n}` }, minutes: { en: 3 },
});
const indexOf = (count: number): StoryIndex => ({
  v: 1, updated: '2026-09-19', count, cadenceDays: 3, pieces: Array.from({ length: count }, (_, i) => piece(i + 1, `w0${i + 1}-01-x`)),
});
const article = (lang: string, id: string) => ({
  id, n: 9, lang, title: 'T', intro: 'I', ref: { book: 'luke', chapter: 18, verse: 1 }, verse: 'v', verseSource: 'KJV', excerpt: true,
  verseAfter: '1', paragraphs: [{ id: '1', text: 'p' }], minutes: 2,
});

let responses = new Map<string, unknown>();
const fetchMock = jest.fn(async (url: string) => {
  const body = responses.get(url);
  if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => body };
});
(globalThis as { fetch?: unknown }).fetch = fetchMock;

beforeEach(() => { store.clear(); responses = new Map(); fetchMock.mockClear(); (logEvent as jest.Mock).mockClear(); __resetStoriesForTest(); });

describe('guards', () => {
  it('the bundled floor is a valid index with valid articles in seven languages', () => {
    expect(isStoryIndex(STORIES_BUNDLED_INDEX)).toBe(true);
    expect(STORIES_BUNDLED_INDEX.count).toBeGreaterThanOrEqual(3);
    for (const lang of ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'fr', 'de']) {
      for (const p of STORIES_BUNDLED_INDEX.pieces) expect(isStoryArticle(STORIES_BUNDLED_ARTICLES[lang]?.[p.id])).toBe(true);
    }
  });
  it('an index whose n does not run 1…count is refused', () => {
    const bad = indexOf(2); bad.pieces[1].n = 5;
    expect(isStoryIndex(bad)).toBe(false);
    expect(isStoryIndex({ count: 1, pieces: [] })).toBe(false);
    expect(isStoryArticle({ id: 'x' })).toBe(false);
  });
});

describe('the index', () => {
  it('starts from the bundled floor and only ever grows', async () => {
    expect((await cachedStoryIndex()).count).toBe(STORIES_BUNDLED_INDEX.count);
    responses.set('https://verses.everlandapps.com/stories/v1/index.json', indexOf(1));   // a stale edge
    expect((await refreshStoryIndex('2026-09-19', true)).count).toBe(STORIES_BUNDLED_INDEX.count);
    responses.set('https://verses.everlandapps.com/stories/v1/index.json', indexOf(12));
    expect((await refreshStoryIndex('2026-09-19', true)).count).toBe(12);
    __resetStoriesForTest();
    expect((await cachedStoryIndex()).count).toBe(12);                                   // stored copy survives a restart
  });
  it('fetches at most once per local day', async () => {
    responses.set('https://verses.everlandapps.com/stories/v1/index.json', indexOf(12));
    await refreshStoryIndex('2026-09-19');
    await refreshStoryIndex('2026-09-19');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await refreshStoryIndex('2026-09-20');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('a failed fetch keeps what it had', async () => {
    expect((await refreshStoryIndex('2026-09-19', true)).count).toBe(STORIES_BUNDLED_INDEX.count);
  });
});

describe('articles', () => {
  const id = STORIES_BUNDLED_INDEX.pieces[0].id;
  it('a bundled article needs no network', async () => {
    const a = await loadStoryArticle('fr', id);
    expect(a.lang).toBe('fr');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('a later story comes from the CDN, is cached, and falls back to English when its language is missing', async () => {
    responses.set('https://verses.everlandapps.com/stories/v1/de/w09-01-x.json', article('de', 'w09-01-x'));
    expect((await loadStoryArticle('de', 'w09-01-x')).lang).toBe('de');
    responses.clear();
    expect((await loadStoryArticle('de', 'w09-01-x')).lang).toBe('de');                 // the stored copy
    responses.set('https://verses.everlandapps.com/stories/v1/en/w09-02-y.json', article('en', 'w09-02-y'));
    expect((await loadStoryArticle('pt', 'w09-02-y')).lang).toBe('en');
    expect(logEvent).toHaveBeenCalledWith('story_lang_fallback', { id: 'w09-02-y', lang: 'pt' });
    await expect(loadStoryArticle('pt', 'w09-03-z')).rejects.toThrow();
  });
});
