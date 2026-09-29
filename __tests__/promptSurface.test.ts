// The gate that stops a prompt ambushing a user who is looking at something
// else. Every blocking prompt in the app goes through it (the nudge coordinator
// reads it before granting), so a hole here is a sheet over the Bible reader.

import {
  setPromptRoute, promptSurfaceSafe, promptSurfaceQuiet, promptRouteAllowed,
  setLaunchOverlayUp, pushSheet, popSheet, routeSettled, ROUTE_SETTLE_MS,
  setNudgeActive, nudgeActive, __resetPromptSurfaceForTest,
} from '../src/state/promptSurface';
import { setInterstitialVisible } from '../src/services/interstitialVisibility';

// The launch overlay starts UP (nothing may be granted under it), so every test
// that expects a grant has to put the app past launch first — and every route
// change holds new grants for the transition settle, so the helper also lets
// that beat pass (fake timers drive Date.now() too).
const onTab = (r = 'prayer') => { setPromptRoute(r); setLaunchOverlayUp(false); jest.advanceTimersByTime(ROUTE_SETTLE_MS); };

beforeEach(() => { jest.useFakeTimers(); __resetPromptSurfaceForTest(); setInterstitialVisible(false); });
afterEach(() => { setInterstitialVisible(false); __resetPromptSurfaceForTest(); jest.useRealTimers(); });

describe('promptSurfaceSafe', () => {
  it('allows the browse tabs', () => {
    for (const r of ['prayer', 'plan', 'profile']) {
      onTab(r);
      expect(promptSurfaceSafe()).toBe(true);
    }
  });

  it('BLOCKS the Bible tab — that screen IS the reader', () => {
    // BibleScreen holds the chapter and verse list itself; it is not a pushed
    // route. Allowing it would permit a sheet over the chapter she is reading,
    // which is the ambush the owner named first.
    onTab('bible');
    expect(promptSurfaceSafe()).toBe(false);
  });

  it('blocks every flow / reader / modal route she chose to be in', () => {
    for (const r of [
      'PrayerFlow', 'GospelPsalm', 'PlanDayWalk', 'PlanVerseRead', 'PlanDayDone',
      'Quiz', 'QuizProgress', 'PuzzleCollection', 'CardCollection',
      'RemoveAds', 'AddWidget', 'Policy', 'HelpCenter', 'HelpAnswer', 'AboutUs',
      'Notifications', 'MoodDashboard', 'Streak', 'PastVerses',
    ]) {
      onTab(r);
      expect(promptSurfaceSafe()).toBe(false);
    }
  });

  it('blocks before the first navigation event lands', () => {
    setLaunchOverlayUp(false);
    expect(promptSurfaceSafe()).toBe(false);
  });
});

// A route change is the START of a native transition. On iOS an RN <Modal>
// asked to present while a fullScreenModal screen is still being dismissed is
// refused by UIKit and never retried — the prompt is lost and its slot blocks
// every later one. So a NEW grant waits out the settle, and the gate notifies
// its subscribers when the beat is over so the coordinator re-arbitrates.
describe('the transition settle after a route change', () => {
  it('holds new grants for ROUTE_SETTLE_MS after arriving on a tab, then opens', () => {
    setLaunchOverlayUp(false);
    setPromptRoute('prayer');
    expect(routeSettled()).toBe(false);
    expect(promptSurfaceQuiet()).toBe(false);
    expect(promptSurfaceSafe()).toBe(false);   // the flow she just left is still sliding away
    jest.advanceTimersByTime(ROUTE_SETTLE_MS - 1);
    expect(promptSurfaceSafe()).toBe(false);
    jest.advanceTimersByTime(1);
    expect(routeSettled()).toBe(true);
    expect(promptSurfaceSafe()).toBe(true);
  });

  it('re-arms on every route change, and a same-route report does not restart it', () => {
    onTab('prayer');
    expect(promptSurfaceSafe()).toBe(true);
    setPromptRoute('plan');                    // tab → tab: a transition all the same
    expect(promptSurfaceSafe()).toBe(false);
    jest.advanceTimersByTime(ROUTE_SETTLE_MS);
    expect(promptSurfaceSafe()).toBe(true);
    setPromptRoute('plan');                    // no change → no new hold
    expect(promptSurfaceSafe()).toBe(true);
  });

  it('covers the longest stack animation with slack, and matches the ads\' iOS settle', () => {
    expect(ROUTE_SETTLE_MS).toBeGreaterThanOrEqual(380 + 100);   // slide_from_bottom 380 in RootNavigator
    expect(ROUTE_SETTLE_MS).toBeLessThanOrEqual(600);            // never a visible wait
  });
});

// The narrow escape hatch for a prompt whose whole subject is an excluded screen
// (today only the Bible-reader guide, on 'bible'). The coordinator applies this
// per REQUEST — so the danger to pin down is one prompt's exception leaking into
// the default, or into the conditions nothing may opt out of.
describe('alsoOn — the per-request route exception', () => {
  it('lets a request that names its screen be granted there', () => {
    onTab('bible');
    expect(promptSurfaceSafe(['bible'])).toBe(true);
  });

  it('does NOT change the default — every other prompt is still blocked on bible', () => {
    onTab('bible');
    expect(promptSurfaceSafe()).toBe(false);
    expect(promptSurfaceSafe([])).toBe(false);
    expect(promptSurfaceSafe(['plan'])).toBe(false);   // naming an unrelated route grants nothing
  });

  it('widens the ROUTE only — an ad, a sheet or the launch overlay still block it', () => {
    onTab('bible');
    setInterstitialVisible(true);
    expect(promptSurfaceSafe(['bible'])).toBe(false);
    setInterstitialVisible(false);
    pushSheet();
    expect(promptSurfaceSafe(['bible'])).toBe(false);
    popSheet();
    setLaunchOverlayUp(true);
    expect(promptSurfaceSafe(['bible'])).toBe(false);
  });

  it('cannot unlock a flow screen she chose to be in', () => {
    // The exception is per-route, not "trust this prompt anywhere". A guide that
    // named PrayerFlow would still be refused there — nothing interrupts a flow.
    onTab('PrayerFlow');
    expect(promptSurfaceSafe(['bible'])).toBe(false);
  });

  it('splits cleanly: the two halves recombine into the whole gate', () => {
    onTab('bible');
    expect(promptRouteAllowed()).toBe(false);
    expect(promptRouteAllowed(['bible'])).toBe(true);
    expect(promptSurfaceQuiet()).toBe(true);          // nothing else owns the screen
    setInterstitialVisible(true);
    expect(promptSurfaceQuiet()).toBe(false);
    expect(promptRouteAllowed(['bible'])).toBe(true); // the route half is unaffected by the ad
  });

  it('blocks under the launch overlay — it is pointerEvents:none, so a prompt there is invisible but live', () => {
    setPromptRoute('prayer');
    jest.advanceTimersByTime(ROUTE_SETTLE_MS);
    expect(promptSurfaceSafe()).toBe(false);   // overlay still up
    setLaunchOverlayUp(false);
    expect(promptSurfaceSafe()).toBe(true);
  });

  it('blocks while a fullscreen interstitial is up, even on a tab', () => {
    onTab();
    expect(promptSurfaceSafe()).toBe(true);
    setInterstitialVisible(true);
    expect(promptSurfaceSafe()).toBe(false);   // the ad owns the screen
    setInterstitialVisible(false);
    expect(promptSurfaceSafe()).toBe(true);    // and it comes back after
  });

  it('blocks while an in-screen sheet is open, and nests', () => {
    onTab();
    pushSheet();
    expect(promptSurfaceSafe()).toBe(false);
    pushSheet();                               // cross-fade: two at once
    popSheet();
    expect(promptSurfaceSafe()).toBe(false);   // still one open
    popSheet();
    expect(promptSurfaceSafe()).toBe(true);
  });

  it('an unbalanced popSheet cannot drive the depth negative and unlock the gate', () => {
    onTab();
    popSheet(); popSheet();
    pushSheet();
    expect(promptSurfaceSafe()).toBe(false);   // one real sheet is open
  });

  it('an unknown / future route name is blocked, not allowed', () => {
    // Fail CLOSED: a new screen added later must not silently become a place
    // where prompts can ambush her.
    onTab('SomeScreenAddedNextYear');
    expect(promptSurfaceSafe()).toBe(false);
  });
});

describe('nudgeActive — for non-coordinator surfaces', () => {
  it('reports whether a coordinator prompt holds the screen', () => {
    expect(nudgeActive()).toBe(false);
    setNudgeActive(true);
    expect(nudgeActive()).toBe(true);
    setNudgeActive(false);
    expect(nudgeActive()).toBe(false);
  });
  it('is independent of the surface gate — the paywall checks it separately', () => {
    onTab();
    setNudgeActive(true);
    expect(promptSurfaceSafe()).toBe(true);    // a NEW grant is still allowed…
    expect(nudgeActive()).toBe(true);          // …but the paywall must yield
  });
});
