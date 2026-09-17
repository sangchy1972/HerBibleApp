// The long-away launch replay (owner 2026-09-16): a return after ≥15 min in
// the background starts from the loading screen again. One AppState listener,
// one pure rule, one flag — pinned here so its exemptions can never drift from
// the hot-start ad's and so the flag can never be left up by a path that
// forgot to lower it.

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

import {
  shouldReplayLaunch, installLaunchReplay, setLaunchReplayHandler, isLaunchReplayUp,
  launchReplayEnded, onLaunchReplayEnd, lastReplayAwayMs, REPLAY_AWAY_MS, __resetLaunchReplayForTest,
} from '../src/services/launchReplay';
import { setLaunchOverlayUp, __resetPromptSurfaceForTest } from '../src/state/promptSurface';
import { setInterstitialVisible } from '../src/services/interstitialVisibility';
import { setNarrationPlaying } from '../src/services/narrationState';

const fire = (s: string) => { for (const fn of [...mockListeners]) fn(s); };
const MIN = 60_000;

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-09-16T10:00:00Z'));
  __resetLaunchReplayForTest();
  __resetPromptSurfaceForTest();
  setLaunchOverlayUp(false);        // the cold start is over
  setInterstitialVisible(false);
  setNarrationPlaying(false);
});
afterEach(() => { __resetLaunchReplayForTest(); jest.useRealTimers(); });

describe('shouldReplayLaunch (pure)', () => {
  const now = 1_000_000;
  const base = { now, adCausedBg: false, overlayEntry: false, launchUp: false };

  it('replays at exactly 15 minutes away', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - REPLAY_AWAY_MS })).toBe(true);
  });
  it('not one millisecond under', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - REPLAY_AWAY_MS + 1 })).toBe(false);
  });
  it('never on a cold start — there is no episode', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: null })).toBe(false);
  });
  it('not for an episode our own interstitial caused', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - 2 * REPLAY_AWAY_MS, adCausedBg: true })).toBe(false);
  });
  it('not for an overlay-card entry', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - 2 * REPLAY_AWAY_MS, overlayEntry: true })).toBe(false);
  });
  it('not while the launch overlay (or a replay) is still up', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - 2 * REPLAY_AWAY_MS, launchUp: true })).toBe(false);
  });
  it('not into a listening session — narration kept playing while the phone was locked', () => {
    expect(shouldReplayLaunch({ ...base, bgAt: now - 2 * REPLAY_AWAY_MS, listening: true })).toBe(false);
  });
});

describe('the listener', () => {
  it('starts a replay after ≥15 min away and lowers the flag when it ends', () => {
    const handler = jest.fn();
    const ended = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    onLaunchReplayEnd(ended);

    fire('background');
    jest.advanceTimersByTime(REPLAY_AWAY_MS);
    fire('active');
    expect(handler).toHaveBeenCalledTimes(1);
    expect(isLaunchReplayUp()).toBe(true);
    expect(lastReplayAwayMs()).toBe(REPLAY_AWAY_MS);

    launchReplayEnded();
    expect(isLaunchReplayUp()).toBe(false);
    expect(ended).toHaveBeenCalledWith(false);
    launchReplayEnded();                        // idempotent — every path may call it
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('a cancelled replay (destination she chose) reports cancelled', () => {
    const ended = jest.fn();
    setLaunchReplayHandler(() => {});
    installLaunchReplay();
    onLaunchReplayEnd(ended);
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    launchReplayEnded(true);
    expect(ended).toHaveBeenCalledWith(true);
  });

  it('counts from the FIRST timestamp across inactive → background', () => {
    const handler = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    fire('inactive');
    jest.advanceTimersByTime(10 * MIN);
    fire('background');
    jest.advanceTimersByTime(5 * MIN);
    fire('active');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('a 14-minute absence is not a replay', () => {
    const handler = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    fire('background'); jest.advanceTimersByTime(14 * MIN); fire('active');
    expect(handler).not.toHaveBeenCalled();
    expect(isLaunchReplayUp()).toBe(false);
  });

  it('an episode that began under our own interstitial is not a replay', () => {
    const handler = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    setInterstitialVisible(true);
    fire('background');                         // the ad activity backgrounds the app
    setInterstitialVisible(false);
    jest.advanceTimersByTime(20 * MIN);
    fire('active');
    expect(handler).not.toHaveBeenCalled();
    // …and the next genuine episode is judged on its own.
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('never stacks: a replay already up ignores a second long return', () => {
    const handler = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('a return with Bible narration playing is not a replay', () => {
    const handler = jest.fn();
    setLaunchReplayHandler(handler);
    installLaunchReplay();
    setNarrationPlaying(true);
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    expect(handler).not.toHaveBeenCalled();
    setNarrationPlaying(false);
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('never raises the flag without a handler to show the overlay', () => {
    installLaunchReplay();
    fire('background'); jest.advanceTimersByTime(REPLAY_AWAY_MS); fire('active');
    expect(isLaunchReplayUp()).toBe(false);
  });

  it('installs one listener no matter how often it is asked', () => {
    installLaunchReplay();
    installLaunchReplay();
    expect(mockListeners.length).toBe(1);
  });
});
