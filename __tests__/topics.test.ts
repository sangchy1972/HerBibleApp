import { TOPICS_INDEX } from '../src/constants/topicsIndex';
import { GUIDED_TOPICS, featuredTopicIds, filterTopics, formatRef, sortedTopics, topicName, topicPageUrl } from '../src/constants/topics';

const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'] as const;

describe('topics index (generated)', () => {
  test('161 frozen ids, unique, each named in all seven languages, all 161 guided', () => {
    expect(TOPICS_INDEX).toHaveLength(161);
    expect(new Set(TOPICS_INDEX.map(t => t.id)).size).toBe(161);
    for (const t of TOPICS_INDEX) {
      for (const l of LANGS) expect(t.names[l]?.trim().length).toBeGreaterThan(0);
      expect(t.verses).toBeGreaterThan(0);
    }
    expect(GUIDED_TOPICS).toHaveLength(161);
    for (const g of GUIDED_TOPICS) expect(g.questions).toBeGreaterThanOrEqual(4);
    expect(GUIDED_TOPICS.map(t => t.id)).toEqual(expect.arrayContaining(['worry', 'anger', 'forgiveness', 'joy']));
  });
});

describe('featuredTopicIds', () => {
  test('nine guided chips a day, shifting by three, wrapping around', () => {
    const a = featuredTopicIds(100);
    const b = featuredTopicIds(101);
    expect(a).toHaveLength(9);
    expect(new Set(a).size).toBe(9);
    for (const id of a) expect(GUIDED_TOPICS.some(t => t.id === id)).toBe(true);
    expect(a.slice(3)).toEqual(b.slice(0, 6));            // slides three places
    expect(featuredTopicIds(100)).toEqual(a);            // deterministic
    expect(featuredTopicIds(-3)).toHaveLength(9);        // negative day numbers never throw
    const seen = new Set<string>();
    const days = Math.ceil((GUIDED_TOPICS.length - 9) / 3) + 1;   // one full lap of the window
    for (let d = 0; d < days; d++) featuredTopicIds(d).forEach(id => seen.add(id));
    expect(seen.size).toBe(GUIDED_TOPICS.length);        // every guided topic gets its turn
  });
});

describe('formatRef + names', () => {
  test('uses the reader\'s book names and an en-dash for ranges', () => {
    expect(formatRef('en', { book: 'psalms', chapter: 23, from: 1, to: 1 })).toBe('Psalms 23:1');
    expect(formatRef('en', { book: 'luke', chapter: 10, from: 41, to: 42 })).toBe('Luke 10:41–42');
    expect(formatRef('pt', { book: 'matthew', chapter: 6, from: 27, to: 27 })).toMatch(/^Mateus 6:27$/);
    expect(formatRef('zh-Hans', { book: 'psalms', chapter: 37, from: 1, to: 1 })).toMatch(/^诗篇 37:1$/);
    expect(formatRef('de', { book: 'revelation-of-john', chapter: 21, from: 4, to: 4 })).toMatch(/21:4$/);
  });
  test('topicName falls back to English; unknown ids echo the id', () => {
    expect(topicName('worry', 'pt')).toBe('Preocupação');
    expect(topicName('worry', 'en')).toBe('Worrying');   // index name (topics.json); the guide's own title is "Worry"
    expect(topicName('nope', 'de')).toBe('nope');
  });
  test('page urls are path-versioned per language', () => {
    expect(topicPageUrl('zh-Hant', 'self-control')).toBe('https://verses.everlandapps.com/topics/v2/zh-Hant/self-control.json');
  });
});

describe('sorting + search', () => {
  test('sorts by the localized name and filters by any language or the id', () => {
    const pt = sortedTopics('pt', GUIDED_TOPICS);
    const names = pt.map(t => t.names.pt);
    expect(names).toEqual([...names].sort(new Intl.Collator('pt', { sensitivity: 'base' }).compare));
    expect(filterTopics('pt', 'preocup').map(t => t.id)).toEqual(['worry']);
    expect(filterTopics('pt', 'WORRY').map(t => t.id)).toEqual(['worry']);
    expect(filterTopics('de', '').length).toBe(161);
    expect(filterTopics('de', 'zzzz')).toEqual([]);
  });
});
