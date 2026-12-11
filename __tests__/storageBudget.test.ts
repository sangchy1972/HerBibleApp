// The storage guard (audit 2026-09-18): Android's AsyncStorage is a 50 MB
// SQLite file shared by re-fetchable caches and her progress. The budget keeps
// a cache bounded (LRU), and a progress write that fails drops the caches,
// retries, and reports — never silently loses the streak.

jest.mock('../src/services/firebase', () => ({ logEvent: jest.fn(), recordError: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent, recordError } from '../src/services/firebase';
import {
  createCacheBudget, setItemCritical, dropReFetchableCaches, approxBytes, __resetStorageBudgetForTest,
} from '../src/services/storageBudget';

type Stub = typeof AsyncStorage & { __store: Map<string, string> };
const store = (AsyncStorage as Stub).__store;

beforeEach(() => { store.clear(); jest.restoreAllMocks(); jest.clearAllMocks(); __resetStorageBudgetForTest(); });

describe('createCacheBudget', () => {
  // Rows are stored, then reported to the budget — one at a time, as the
  // service does (`setItem(...).then(() => put(...))`).
  const stored = async (bud: ReturnType<typeof createCacheBudget>, k: string, n: number) => { store.set(k, 'x'); bud.put(k, n); await bud.flush(); };

  it('evicts the oldest rows once the budget is exceeded, keeping the newest', async () => {
    const b = createCacheBudget('lex:', 100);
    for (const [k, n] of [['lex:a', 40], ['lex:b', 40], ['lex:c', 40]] as const) await stored(b, k, n);
    expect(store.has('lex:a')).toBe(false);
    expect(store.has('lex:b')).toBe(true);
    expect(store.has('lex:c')).toBe(true);
    const ledger = JSON.parse(store.get('lex:ledger:v1') as string) as [string, number][];
    expect(ledger.map(r => r[0])).toEqual(['lex:b', 'lex:c']);
  });
  it('a touched row is recent again and survives the next eviction', async () => {
    const b = createCacheBudget('lex:', 100);
    for (const k of ['lex:a', 'lex:b']) await stored(b, k, 40);
    b.touch('lex:a');
    await stored(b, 'lex:c', 40);
    expect(store.has('lex:a')).toBe(true);
    expect(store.has('lex:b')).toBe(false);
  });
  it('re-putting a row replaces its size instead of double-counting', async () => {
    const b = createCacheBudget('lex:', 100);
    await stored(b, 'lex:a', 60);
    await stored(b, 'lex:a', 30);
    await stored(b, 'lex:b', 60);
    expect(store.has('lex:a')).toBe(true);     // 30 + 60 = 90 ≤ 100
  });
  it('a missing ledger re-seeds from the rows already under the prefix, so they stay evictable', async () => {
    store.set('lex:old1', 'x'); store.set('lex:old2', 'x'); store.set('other:keep', 'x');
    const b = createCacheBudget('lex:', 20_000, 8_000);
    store.set('lex:new', 'x'); b.put('lex:new', 8_000);           // 3 × 8 000 > 20 000 → one old row goes
    await b.flush();
    expect(store.has('lex:new')).toBe(true);
    expect(store.has('other:keep')).toBe(true);
    expect([store.has('lex:old1'), store.has('lex:old2')].filter(Boolean)).toHaveLength(1);
  });
  it('a corrupt ledger does not throw and is rebuilt', async () => {
    store.set('lex:ledger:v1', '{not json');
    const b = createCacheBudget('lex:', 100);
    store.set('lex:a', 'x'); b.put('lex:a', 10);
    await expect(b.flush()).resolves.toBeUndefined();
    expect(JSON.parse(store.get('lex:ledger:v1') as string)).toEqual([['lex:a', 10]]);
  });
  it('approxBytes errs on the large side', () => {
    expect(approxBytes('abcd')).toBe(5);
  });
});

describe('setItemCritical', () => {
  it('a plain write just writes', async () => {
    await setItemCritical('prayer:v1', '{"streak":4}');
    expect(store.get('prayer:v1')).toBe('{"streak":4}');
    expect(recordError).not.toHaveBeenCalled();
  });
  it('a failed write drops the re-fetchable caches, retries once, and reports once per session', async () => {
    store.set('lexicon:kjv:v1:genesis:1', 'big'); store.set('topics:page:v2:en:anxiety', 'big');
    store.set('topics:prefetched:v2:en', '1'); store.set('bible:commentary:abc:en:genesis:1', 'big');
    store.set('bible:ch:abc:en-kjv:genesis:1', 'hers'); store.set('quiz:progress:v1', 'hers');
    const real = AsyncStorage.setItem;
    let fails = 1;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => {
      if (fails > 0) { fails -= 1; throw new Error('database or disk is full'); }
      return real(k, v);
    });
    await setItemCritical('prayer:v1', '{"streak":5}');
    expect(store.get('prayer:v1')).toBe('{"streak":5}');
    for (const k of ['lexicon:kjv:v1:genesis:1', 'topics:page:v2:en:anxiety', 'topics:prefetched:v2:en', 'bible:commentary:abc:en:genesis:1']) expect(store.has(k)).toBe(false);
    for (const k of ['bible:ch:abc:en-kjv:genesis:1', 'quiz:progress:v1']) expect(store.has(k)).toBe(true);
    expect(recordError).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith('storage_write_failed', expect.objectContaining({ recovered: 1 }));
    // a second failure in the same session is not reported again
    fails = 1;
    await setItemCritical('prayer:v1', '{"streak":6}');
    expect(store.get('prayer:v1')).toBe('{"streak":6}');
    expect(recordError).toHaveBeenCalledTimes(1);
  });
  it('never rejects, even when the retry fails too', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('full'));
    await expect(setItemCritical('prayer:v1', 'x')).resolves.toBeUndefined();
    expect(logEvent).toHaveBeenCalledWith('storage_write_failed', expect.objectContaining({ recovered: 0 }));
  });
  it('dropReFetchableCaches touches only the cache prefixes', async () => {
    store.set('lexicon:ledger:v1', '[]'); store.set('bibleGuide:done:v1', '1');
    expect(await dropReFetchableCaches()).toBe(1);
    expect(store.has('bibleGuide:done:v1')).toBe(true);
  });

  it('defers iOS background NSCocoaErrorDomain Code=257 writes until foreground without wiping caches', async () => {
    const rn = require('react-native');
    const prevOs = rn.Platform.OS;
    const prevAppState = rn.AppState;
    const listeners: Array<(state: string) => void> = [];
    rn.Platform.OS = 'ios';
    rn.AppState = {
      currentState: 'background',
      addEventListener: (_ev: string, fn: (state: string) => void) => {
        listeners.push(fn);
        return { remove: () => {} };
      },
    };
    try {
      store.set('lexicon:kjv:v1:genesis:1', 'keep-me');
      const real = AsyncStorage.setItem;
      let locked = true;
      jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k: string, v: string) => {
        if (locked) throw new Error('Failed to read storage file. NSCocoaErrorDomain Code=257 manifest.json permission denied');
        return real(k, v);
      });

      await setItemCritical('quiz:progress:v1', '{"setIndex":2}');
      // Did not wipe caches or spam Crashlytics while backgrounded/locked
      expect(store.has('lexicon:kjv:v1:genesis:1')).toBe(true);
      expect(recordError).not.toHaveBeenCalled();
      expect(store.get('quiz:progress:v1')).toBeUndefined();

      // App comes back to active (device unlocked) -> deferred write flushes cleanly
      locked = false;
      rn.AppState.currentState = 'active';
      for (const fn of listeners) fn('active');
      await new Promise(r => setTimeout(r, 0));
      expect(store.get('quiz:progress:v1')).toBe('{"setIndex":2}');
      expect(recordError).not.toHaveBeenCalled();
    } finally {
      rn.Platform.OS = prevOs;
      rn.AppState = prevAppState;
    }
  });
});
