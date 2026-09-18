// Topic-page prefetch (owner 2026-09-16: the content must be on the device
// before the tap). The sweep must be resumable, version-scoped, foreground
// only, and must never re-download what is already stored.

jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
}));

import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prefetchAllTopics, prefetchTopicPages, cachedTopicPage, __resetTopicsPrefetchForTest } from '../src/services/topicsService';
import { TOPIC_PAGE_VERSION } from '../src/constants/topics';

type Stub = typeof AsyncStorage & { __store: Map<string, string> };
const store = (AsyncStorage as Stub).__store;
const key = (lang: string, id: string) => `topics:page:v${TOPIC_PAGE_VERSION}:${lang}:${id}`;
const page = (lang: string, id: string) => ({ v: 2, lang, topic: id, title: `T ${id}`, intro: 'i', questions: [], related: [], verses: [] });

let failing = new Set<string>();
const fetchMock = jest.fn(async (url: string) => {
  const m = /\/topics\/v\d+\/([^/]+)\/([^/]+)\.json$/.exec(url);
  if (!m) return { ok: false, status: 404, json: async () => ({}) };
  const [, lang, id] = m;
  if (failing.has(id)) return { ok: false, status: 503, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => page(lang, id) };
});
(globalThis as { fetch?: unknown }).fetch = fetchMock;

beforeEach(() => {
  store.clear();
  failing = new Set();
  fetchMock.mockClear();
  __resetTopicsPrefetchForTest();
  jest.restoreAllMocks();
  (AppState as { currentState: string }).currentState = 'active';
});

describe('prefetchAllTopics', () => {
  it('stores every page under the versioned key, stamps done, and never fetches again', async () => {
    await expect(prefetchAllTopics('en', ['a', 'b', 'c'])).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(store.has(key('en', 'a')) && store.has(key('en', 'b')) && store.has(key('en', 'c'))).toBe(true);
    expect(store.get(`topics:prefetched:v${TOPIC_PAGE_VERSION}:en`)).toBe('1');
    await expect(prefetchAllTopics('en', ['a', 'b', 'c'])).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('skips pages already stored', async () => {
    store.set(key('de', 'a'), JSON.stringify(page('de', 'a')));
    await expect(prefetchAllTopics('de', ['a', 'b'])).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/de/b.json');
  });

  it('a failed page leaves no done stamp, and the next sweep fetches only what is missing', async () => {
    failing = new Set(['b']);
    await expect(prefetchAllTopics('fr', ['a', 'b', 'c'])).resolves.toBe(false);
    expect(store.has(key('fr', 'a')) && store.has(key('fr', 'c'))).toBe(true);
    expect(store.has(key('fr', 'b'))).toBe(false);
    expect(store.has(`topics:prefetched:v${TOPIC_PAGE_VERSION}:fr`)).toBe(false);
    failing = new Set();
    fetchMock.mockClear();
    await expect(prefetchAllTopics('fr', ['a', 'b', 'c'])).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/fr/b.json');
  });

  it('drops pages cached under an older path version', async () => {
    store.set('topics:page:v1:en:old', '{}');
    await prefetchAllTopics('en', ['a']);
    expect(store.has('topics:page:v1:en:old')).toBe(false);
    expect(store.has(key('en', 'a'))).toBe(true);
  });

  it('does nothing off the foreground and reports incomplete', async () => {
    (AppState as { currentState: string }).currentState = 'background';
    await expect(prefetchAllTopics('pt', ['a'])).resolves.toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.has(`topics:prefetched:v${TOPIC_PAGE_VERSION}:pt`)).toBe(false);
  });

  it('a dead link stops the sweep after three consecutive failures and backs off ten minutes', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    failing = new Set(ids);
    await expect(prefetchAllTopics('en', ids)).resolves.toBe(false);
    // two workers: the first three failures stop both; never all eight
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(4);
    fetchMock.mockClear();
    failing = new Set();
    await expect(prefetchAllTopics('en', ids)).resolves.toBe(false);   // inside the back-off window
    expect(fetchMock).not.toHaveBeenCalled();
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000);
    await expect(prefetchAllTopics('en', ids)).resolves.toBe(true);    // window over → sweeps and completes
    expect(fetchMock).toHaveBeenCalledTimes(ids.length);
  });

  it('a backgrounding interruption does not back off — the next call sweeps again', async () => {
    (AppState as { currentState: string }).currentState = 'background';
    await expect(prefetchAllTopics('de', ['a', 'b'])).resolves.toBe(false);
    (AppState as { currentState: string }).currentState = 'active';
    await expect(prefetchAllTopics('de', ['a', 'b'])).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('de-duplicates a sweep already running for the language', async () => {
    const first = prefetchAllTopics('es', ['a', 'b']);
    const second = prefetchAllTopics('es', ['a', 'b']);
    expect(second).toBe(first);
    await first;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('prefetchTopicPages', () => {
  it('warms the listed pages, skipping stored ones, and the tap then reads the cache', async () => {
    store.set(key('en', 'a'), JSON.stringify(page('en', 'a')));
    await prefetchTopicPages('en', ['a', 'b']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/en/b.json');
    await expect(cachedTopicPage('en', 'b')).resolves.toMatchObject({ topic: 'b' });
  });

  it('a page that fails is simply left for the next sweep', async () => {
    failing = new Set(['a']);
    await expect(prefetchTopicPages('en', ['a', 'b'])).resolves.toBeUndefined();
    expect(store.has(key('en', 'a'))).toBe(false);
    expect(store.has(key('en', 'b'))).toBe(true);
  });
});

describe('one language on disk', () => {
  it('the sweep drops the other languages\' pages and stale done stamps, keeps its own', async () => {
    store.set(key('de', 'anxiety'), JSON.stringify(page('de', 'anxiety')));
    store.set('topics:prefetched:v' + TOPIC_PAGE_VERSION + ':de', '1');
    store.set('topics:prefetched:v1:en', '1');
    store.set(key('en', 'anxiety'), JSON.stringify(page('en', 'anxiety')));
    await prefetchAllTopics('en', ['anxiety', 'fear']);
    expect(store.has(key('de', 'anxiety'))).toBe(false);
    expect(store.has('topics:prefetched:v' + TOPIC_PAGE_VERSION + ':de')).toBe(false);
    expect(store.has('topics:prefetched:v1:en')).toBe(false);
    expect(store.has(key('en', 'anxiety'))).toBe(true);
    expect(store.has(key('en', 'fear'))).toBe(true);
    expect(store.get('topics:prefetched:v' + TOPIC_PAGE_VERSION + ':en')).toBe('1');
  });
});
