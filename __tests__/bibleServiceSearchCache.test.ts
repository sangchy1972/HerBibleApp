// The reader's search scans every cached chapter first. A poisoned row (an
// error page an older build cached as a chapter) used to throw out of the
// whole scan — every query then sat on "searching…" for good (review
// 2026-09-24). The scan now skips such a row and drops it, as fetchChapter does.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CORPUS_COMMIT } from '../src/constants/corpus';
import { searchCachedVerses } from '../src/services/bibleService';

const key = (code: string, slug: string, ch: number) => `bible:ch:${CORPUS_COMMIT.slice(0, 7)}:${code}:${slug}:${ch}`;

describe('searchCachedVerses', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('skips and evicts a cached row that is not a chapter, and still returns the real hits', async () => {
    await AsyncStorage.setItem(key('kjv', 'genesis', 1), JSON.stringify({ verses: [{ verse: 1, text: 'In the beginning God created the heaven and the earth.' }] }));
    await AsyncStorage.setItem(key('kjv', 'genesis', 2), JSON.stringify({ error: 'not found', status: 404 }));
    await AsyncStorage.setItem(key('kjv', 'john', 1), 'not even json');
    const hits = await searchCachedVerses('kjv', 'beginning');
    expect(hits).toEqual([{ bookSlug: 'genesis', chapter: 1, verse: 1, text: 'In the beginning God created the heaven and the earth.' }]);
    expect(await AsyncStorage.getItem(key('kjv', 'genesis', 2))).toBeNull();     // poisoned row gone
    expect(await AsyncStorage.getItem(key('kjv', 'genesis', 1))).not.toBeNull(); // the chapter stays
  });
});
