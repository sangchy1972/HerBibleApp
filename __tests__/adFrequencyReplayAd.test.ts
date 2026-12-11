// One return, one ad. A ≥15-min return replays the launch loading screen
// (services/launchReplay) and the hot-start interstitial is shown ON it: the
// +600 ms decision hands the episode to the overlay instead of firing, and the
// overlay's requestReplayAd() asks with the same facts. Shorter returns keep
// the settled app_open behaviour untouched.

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
jest.mock('../src/services/ads', () => ({ maybeShowInterstitial: jest.fn(), showInterstitialAfterNavigation: jest.fn(), adsOnForeground: jest.fn(), adsInitialized: () => true, areAdsRemoved: () => false }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { maybeShowInterstitial } from '../src/services/ads';
import { initAdFrequency, requestReplayAd, REPLAY_FILL_WAIT_MS } from '../src/services/adFrequency';
import {
  installLaunchReplay, setLaunchReplayHandler, launchReplayEnded, REPLAY_AWAY_MS, __resetLaunchReplayForTest,
} from '../src/services/launchReplay';
import { setLaunchOverlayUp, __resetPromptSurfaceForTest } from '../src/state/promptSurface';
import { setInterstitialVisible } from '../src/services/interstitialVisibility';

const show = maybeShowInterstitial as jest.Mock;
const fire = (s: string) => { for (const fn of [...mockListeners]) fn(s); };
const handler = jest.fn();

/** Background, come back `ms` later, and let the +600 ms hot-start beat run. */
async function returnAfter(ms: number): Promise<void> {
  fire('background');
  jest.advanceTimersByTime(ms);
  fire('active');
  await jest.advanceTimersByTimeAsync(600);
}

// Seed an established returning user (installed 2 days earlier -> Day 3+) so
// the 15s hot-start threshold applies as expected for returning-user replays.
beforeAll(async () => {
  await AsyncStorage.setItem('ads:firstLaunchYmd', '2026-09-14');
  await initAdFrequency();
});
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-09-16T10:00:00Z'));
  show.mockClear();
  handler.mockClear();
  __resetLaunchReplayForTest();
  __resetPromptSurfaceForTest();
  setLaunchOverlayUp(false);
  setInterstitialVisible(false);
  setLaunchReplayHandler(handler);
  installLaunchReplay();
});
afterEach(() => { setInterstitialVisible(false); __resetLaunchReplayForTest(); jest.useRealTimers(); });

describe('the replay owns the hot-start ad', () => {
  it('hands a ≥15-min return to the overlay and resolves shown when the ad presents', async () => {
    await returnAfter(REPLAY_AWAY_MS);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();                          // nothing fired at +600 ms

    const p = requestReplayAd();
    await jest.advanceTimersByTimeAsync(0);                       // the stash read
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('app_open', { waitForFillMs: REPLAY_FILL_WAIT_MS });
    setInterstitialVisible(true);                                 // the fill presented
    await expect(p).resolves.toBe('shown');
  });

  it('resolves skipped when nothing presents inside the window', async () => {
    await returnAfter(REPLAY_AWAY_MS);
    const p = requestReplayAd();
    await jest.advanceTimersByTimeAsync(REPLAY_FILL_WAIT_MS + 1_000);
    await expect(p).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('asks at most once per return', async () => {
    await returnAfter(REPLAY_AWAY_MS);
    const p = requestReplayAd();
    await jest.advanceTimersByTimeAsync(0);
    setInterstitialVisible(true);
    await expect(p).resolves.toBe('shown');
    await expect(requestReplayAd()).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('a replay cancelled for a destination she chose hands the episode back to the classic decision', async () => {
    await returnAfter(REPLAY_AWAY_MS);
    expect(show).not.toHaveBeenCalled();
    launchReplayEnded(true);                                      // the overlay bailed out
    await jest.advanceTimersByTimeAsync(0);                       // the classic decision's stash read
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('app_open', { waitForFillMs: 5_000 });
    await expect(requestReplayAd()).resolves.toBe('skipped');   // the episode is spent
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('a replay that ran to its end hands nothing back', async () => {
    await returnAfter(REPLAY_AWAY_MS);
    const p = requestReplayAd();
    await jest.advanceTimersByTimeAsync(0);
    setInterstitialVisible(true);
    await expect(p).resolves.toBe('shown');
    setInterstitialVisible(false);
    launchReplayEnded(false);
    await jest.advanceTimersByTimeAsync(0);
    expect(show).toHaveBeenCalledTimes(1);
  });
});

describe('shorter returns are untouched', () => {
  it('a 20-second return fires the classic app_open at +600 ms and hands nothing over', async () => {
    await returnAfter(20_000);
    expect(handler).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith('app_open', { waitForFillMs: 5_000 });
    await expect(requestReplayAd()).resolves.toBe('skipped');
    expect(show).toHaveBeenCalledTimes(1);
  });

  it('a 10-second flap fires nothing at all', async () => {
    await returnAfter(10_000);
    expect(handler).not.toHaveBeenCalled();
    expect(show).not.toHaveBeenCalled();
  });
});
