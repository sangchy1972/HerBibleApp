// The PRAY / body-tap stash written by the headless handler (index.ts) and
// drained by DeepLinkHandler. It has an age now (2026-09-24 review): a stash
// nobody drained — she swiped the launching app away before the navigator
// mounted — used to route a plain cold open days later into PrayerFlow, and
// skip that open's launch ad and resume ritual on the way.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parsePendingRoute, peekPendingRoute, PENDING_ROUTE_KEY, PENDING_ROUTE_MAX_AGE_MS } from '../src/services/pendingNotifRoute';

const t0 = Date.UTC(2026, 8, 24, 21, 0);
const stash = (at: number, slot = 'night') => JSON.stringify({ slot, at });

describe('parsePendingRoute', () => {
  it('a stash written moments ago routes', () => {
    expect(parsePendingRoute(stash(t0), t0 + 5_000)).toEqual({ slot: 'night', at: t0 });
  });

  it('dies at exactly the max age plus one millisecond', () => {
    expect(parsePendingRoute(stash(t0), t0 + PENDING_ROUTE_MAX_AGE_MS)).not.toBeNull();
    expect(parsePendingRoute(stash(t0), t0 + PENDING_ROUTE_MAX_AGE_MS + 1)).toBeNull();
  });

  it('a stash from the future (a clock set back) is absent, not fresh forever', () => {
    expect(parsePendingRoute(stash(t0 + 1), t0)).toBeNull();
  });

  it('a stash from a build that stamped no age, garbage, and nothing are all absent', () => {
    expect(parsePendingRoute(JSON.stringify({ slot: 'morning' }), t0)).toBeNull();
    expect(parsePendingRoute(JSON.stringify({ at: t0 }), t0)).toBeNull();
    expect(parsePendingRoute('{not json', t0)).toBeNull();
    expect(parsePendingRoute('null', t0)).toBeNull();
    expect(parsePendingRoute(null, t0)).toBeNull();
  });
});

describe('peekPendingRoute', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('hands back a fresh stash untouched', async () => {
    const raw = stash(Date.now(), 'morning');
    await AsyncStorage.setItem(PENDING_ROUTE_KEY, raw);
    expect(await peekPendingRoute()).toBe(raw);
    expect(await AsyncStorage.getItem(PENDING_ROUTE_KEY)).toBe(raw);
  });

  it('removes a stale stash on sight so no later reader trips over it', async () => {
    await AsyncStorage.setItem(PENDING_ROUTE_KEY, stash(Date.now() - PENDING_ROUTE_MAX_AGE_MS - 1));
    expect(await peekPendingRoute()).toBeNull();
    expect(await AsyncStorage.getItem(PENDING_ROUTE_KEY)).toBeNull();
  });

  it('is null with nothing stashed', async () => {
    expect(await peekPendingRoute()).toBeNull();
  });
});
