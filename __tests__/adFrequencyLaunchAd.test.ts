// The cold start's ad (owner 2026-09-24): the launch overlay asks on its verse
// scene, the request waits for GMA to come up inside its window, and one
// process asks once. Mirrors adFrequencyReplayAd.test.ts.

type Listener = (s: string) => void;
const mockListeners: Listener[] = [];
let appState = 'active';
jest.mock('react-native', () => ({
  AppState: {
    get currentState() { return appState; },
    addEventListener: (_: string, fn: Listener) => {
      mockListeners.push(fn);
      return { remove: () => { const i = mockListeners.indexOf(fn); if (i >= 0) mockListeners.splice(i, 1); } };
    },
  },
}));
let initialized = true;
let adsRemoved = false;
jest.mock('../src/services/ads', () => ({
  maybeShowInterstitial: jest.fn(),
  showInterstitialAfterNavigation: jest.fn(),
  adsOnForeground: jest.fn(),
  adsInitialized: () => initialized,
  areAdsRemoved: () => adsRemoved,
}));
jest.mock('../src/services/pendingNotifRoute', () => ({ peekPendingRoute: jest.fn(async () => null) }));

import { maybeShowInterstitial } from '../src/services/ads';
import { peekPendingRoute } from '../src/services/pendingNotifRoute';
import { requestLaunchAd, LAUNCH_FILL_WAIT_MS, __resetLaunchAdForTest, suppressNextHotStart } from '../src/services/adFrequency';
import { setInterstitialVisible } from '../src/services/interstitialVisibility';
import { setLaunchOverlayUp } from '../src/state/promptSurface';

const show = maybeShowInterstitial as jest.Mock;
const pending = peekPendingRoute as jest.Mock;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-09-24T08:00:00Z'));
  show.mockClear();
  pending.mockResolvedValue(null);
  initialized = true;
  adsRemoved = false;
  appState = 'active';
  setInterstitialVisible(false);
  setLaunchOverlayUp(true);
  __resetLaunchAdForTest();
});
afterEach(() => { setInterstitialVisible(false); setLaunchOverlayUp(false); jest.useRealTimers(); });

// The vetoes the review added (2026-09-24): a reminder tap that already
// routed, ad-free, and an overlay that left before GMA came up.
describe("the cold start's vetoes", () => {
  it('resolves at once for an ad-free user — no ask, no hold on the verse', async () => {
    adsRemoved = true;
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);
    await expect(p).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });

  it('skips when a prayer reminder already routed into PrayerFlow (the hot-start suppression is armed), and burns the flag', async () => {
    suppressNextHotStart();
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);
    await expect(p).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
    __resetLaunchAdForTest();                                     // consumed: the next launch asks
    const q = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);
    expect(show).toHaveBeenCalledTimes(1);
    setInterstitialVisible(true);
    await expect(q).resolves.toBe('shown');
  });

  it('skips when the reminder route lands during the GMA wait (a body-tap launch answers late)', async () => {
    initialized = false;
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(500);
    suppressNextHotStart();
    initialized = true;
    await jest.advanceTimersByTimeAsync(300);
    await expect(p).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });

  it('never asks once the overlay has left (the 11 s cap beat a slow init)', async () => {
    initialized = false;
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(500);
    setLaunchOverlayUp(false);
    initialized = true;
    await jest.advanceTimersByTimeAsync(300);
    await expect(p).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });
});

describe('the cold start asks for its ad on the verse scene', () => {
  it('asks at once when GMA is up and resolves shown when the ad presents', async () => {
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);                       // the stash read
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('cold_start', { waitForFillMs: LAUNCH_FILL_WAIT_MS });
    setInterstitialVisible(true);
    await expect(p).resolves.toBe('shown');
  });

  it('waits for GMA to initialise inside the window, then asks with the time left', async () => {
    initialized = false;
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(show).not.toHaveBeenCalled();
    initialized = true;
    await jest.advanceTimersByTimeAsync(300);
    expect(show).toHaveBeenCalledTimes(1);
    const wait = show.mock.calls[0][1].waitForFillMs as number;
    expect(wait).toBeGreaterThan(LAUNCH_FILL_WAIT_MS - 1_600);
    expect(wait).toBeLessThan(LAUNCH_FILL_WAIT_MS - 1_000);
    setInterstitialVisible(true);
    await expect(p).resolves.toBe('shown');
  });

  it('resolves skipped when nothing presents inside the window, and when GMA never comes up', async () => {
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(LAUNCH_FILL_WAIT_MS + 1_000);
    await expect(p).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);

    __resetLaunchAdForTest();
    initialized = false;
    const q = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(LAUNCH_FILL_WAIT_MS + 1_000);
    await expect(q).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);                        // never asked
  });

  it('asks once per process', async () => {
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);
    setInterstitialVisible(true);
    await expect(p).resolves.toBe('shown');
    await expect(requestLaunchAd()).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('a pending notification route or an interstitial already up vetoes it', async () => {
    pending.mockResolvedValueOnce('prayer');
    await expect(requestLaunchAd()).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
    __resetLaunchAdForTest();
    setInterstitialVisible(true);
    await expect(requestLaunchAd()).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });

  it('does not ask while the app is not in the foreground', async () => {
    initialized = false;
    const p = requestLaunchAd();
    await jest.advanceTimersByTimeAsync(0);
    appState = 'background';
    initialized = true;
    await jest.advanceTimersByTimeAsync(300);
    await expect(p).resolves.toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });
});
