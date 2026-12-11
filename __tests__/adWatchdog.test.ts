// The ad watchdog turns "the app died while an ad was up" — invisible to
// Crashlytics on iOS (jetsam / watchdog kills) — into a launch-time signal.

jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  PixelRatio: { get: () => 3 },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { setInterstitialVisible, onInterstitialVisibility } from '../src/services/interstitialVisibility';
import { installAdWatchdog, checkAdDeathOnLaunch, __resetAdWatchdogForTest } from '../src/services/adWatchdog';

const store = (AsyncStorage as unknown as { __store: Map<string, string> }).__store;
const KEY = 'ads:interstitialUp:v1';
const flush = () => new Promise(r => setTimeout(r, 0));

beforeEach(() => { store.clear(); setInterstitialVisible(false); __resetAdWatchdogForTest(); });
afterEach(() => { setInterstitialVisible(false); });

describe('ad watchdog', () => {
  it('stamps the placement while an interstitial is up and clears it on close', async () => {
    installAdWatchdog();
    setInterstitialVisible(true, 'app_open');
    await flush();
    expect(JSON.parse(store.get(KEY) ?? '{}')).toMatchObject({ placement: 'app_open' });
    setInterstitialVisible(false);
    await flush();
    expect(store.has(KEY)).toBe(false);
  });

  it('a stamp still on disk at launch is reported once, with its age, then cleared', async () => {
    store.set(KEY, JSON.stringify({ placement: 'prayer_end', at: Date.now() - 12_000 }));
    const found = await checkAdDeathOnLaunch();
    expect(found).toEqual({ placement: 'prayer_end', ageS: 12 });
    await flush();
    expect(store.has(KEY)).toBe(false);
    await expect(checkAdDeathOnLaunch()).resolves.toBeNull();
  });

  it('a clean previous session reports nothing', async () => {
    await expect(checkAdDeathOnLaunch()).resolves.toBeNull();
  });

  it('tolerates a damaged stamp', async () => {
    store.set(KEY, '{not json');
    await expect(checkAdDeathOnLaunch()).resolves.toEqual({ placement: 'unknown', ageS: -1 });
  });

  it('visibility subscribers still receive the placement', () => {
    const seen: Array<[boolean, string | undefined]> = [];
    const off = onInterstitialVisibility((v, p) => { seen.push([v, p]); });
    setInterstitialVisible(true, 'nav');
    setInterstitialVisible(false);
    off();
    expect(seen).toEqual([[true, 'nav'], [false, undefined]]);
  });

  it('serializes disk writes so a fast close never leaves a stale stamp behind a slow setItem', async () => {
    installAdWatchdog();
    let resolveSet!: () => void;
    const origSet = AsyncStorage.setItem;
    const spy = jest.spyOn(AsyncStorage, 'setItem').mockImplementationOnce((k: string, v: string) => {
      return new Promise<void>(res => {
        resolveSet = () => {
          store.set(k, v);
          res();
        };
      });
    });

    setInterstitialVisible(true, 'app_open');
    // Immediately closed (e.g., show() threw or rejected in the same tick)
    setInterstitialVisible(false);
    await flush();
    // Now the earlier setItem finishes late — removeItem MUST run AFTER it.
    resolveSet();
    await flush();
    await flush();
    spy.mockRestore();
    expect(store.has(KEY)).toBe(false);
    expect(origSet).toBeDefined();
  });
});
