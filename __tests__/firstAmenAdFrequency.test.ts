// Verifies that adFrequency triggers (cold-start launch ad, resume replay ad,
// and nav/nav_churn) immediately skip without waiting or building up counters
// while the First-Amen ad gate is locked.

type Listener = (s: string) => void;
const mockListeners: Listener[] = [];
jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_: string, fn: Listener) => {
      mockListeners.push(fn);
      return { remove: () => { const i = mockListeners.indexOf(fn); if (i >= 0) mockListeners.splice(i, 1); } };
    },
  },
}));

let firstAmenUnlocked = false;
jest.mock('../src/services/ads', () => ({
  maybeShowInterstitial: jest.fn(),
  showInterstitialAfterNavigation: jest.fn(),
  adsOnForeground: jest.fn(),
  adsInitialized: () => true,
  areAdsRemoved: () => false,
  isAdFreeNow: () => false,
  isFirstAmenAdUnlocked: () => firstAmenUnlocked,
}));
jest.mock('../src/services/pendingNotifRoute', () => ({ peekPendingRoute: jest.fn(async () => null) }));

import { maybeShowInterstitial, showInterstitialAfterNavigation } from '../src/services/ads';
import {
  __resetLaunchAdForTest,
  initAdFrequency,
  noteNavigation,
  requestLaunchAd,
} from '../src/services/adFrequency';
import { setInterstitialVisible } from '../src/services/interstitialVisibility';
import { setLaunchOverlayUp } from '../src/state/promptSurface';

const show = maybeShowInterstitial as jest.Mock;
const showAfterNav = showInterstitialAfterNavigation as jest.Mock;
const fireAppState = (s: string) => { for (const fn of [...mockListeners]) fn(s); };

beforeAll(async () => { await initAdFrequency(); });
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-11T10:00:00Z'));
  firstAmenUnlocked = false;
  show.mockClear();
  showAfterNav.mockClear();
  setInterstitialVisible(false);
  setLaunchOverlayUp(true);
  __resetLaunchAdForTest();
});
afterEach(() => {
  setInterstitialVisible(false);
  setLaunchOverlayUp(false);
  jest.useRealTimers();
});

describe('adFrequency respects First-Amen Ad Gate', () => {
  it('requestLaunchAd resolves skipped immediately before first Amen (no 4s loading stall)', async () => {
    const res = await requestLaunchAd();
    expect(res).toBe('skipped');
    expect(show).not.toHaveBeenCalled();
  });

  it('hot-start and nav_churn do not fire or accumulate before first Amen, and work cleanly after', async () => {
    // 10 screen switches before first Amen -> zero ads AND zero stored churn count.
    const routes = ['prayer', 'bible', 'plan', 'profile', 'prayer', 'bible', 'plan', 'profile', 'prayer', 'bible'];
    for (const r of routes) noteNavigation(r);
    expect(showAfterNav).not.toHaveBeenCalled();

    // Background 30s -> return active before first Amen -> zero hot-start ad.
    setLaunchOverlayUp(false);
    fireAppState('background');
    jest.advanceTimersByTime(30_000);
    fireAppState('active');
    await jest.advanceTimersByTimeAsync(1_000);
    expect(show).not.toHaveBeenCalled();

    // Unlock after first Amen: first switch should NOT fire stale churn count!
    firstAmenUnlocked = true;
    noteNavigation('plan');
    expect(showAfterNav).not.toHaveBeenCalled();

    // Day 1 gentle threshold: a 30s background return stays quiet even after
    // first Amen (requires >=60s on Day 1); a 65s return fires app_open cleanly!
    fireAppState('background');
    jest.advanceTimersByTime(30_000);
    fireAppState('active');
    await jest.advanceTimersByTimeAsync(1_000);
    expect(show).not.toHaveBeenCalled();

    fireAppState('background');
    jest.advanceTimersByTime(65_000);
    fireAppState('active');
    await jest.advanceTimersByTimeAsync(1_000);
    expect(show).toHaveBeenCalledWith('app_open', { waitForFillMs: 5_000 });
  });
});
