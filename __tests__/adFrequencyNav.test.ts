// Pure-reducer tests for the day-tiered navigation ad triggers:
//   • Day 1 (dayIndex 0): gentle — zero nav/churn interstitials, 60s hot-start, 90s floor
//   • Day 2 (dayIndex 1): transitional — nav_churn every 6 switches (60s quiet), 15s hot-start, 60s floor
//   • Day 3+ (dayIndex >= 2): aggressive — nav_churn every 4 switches (45s quiet, no tab collapse)
//     AND deep nav every 3 non-collapsed transitions, 15s hot-start, 45s floor.
//
// adFrequency imports react-native's AppState + AsyncStorage + ads at module
// scope, so the module is mocked away below and only the pure export is exercised.

jest.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove: () => {} }), currentState: 'active' } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {} }));
jest.mock('../src/services/ads', () => ({ maybeShowInterstitial: jest.fn(), showInterstitialAfterNavigation: jest.fn(), adsOnForeground: jest.fn(), adsInitialized: () => true, areAdsRemoved: () => false }));
jest.mock('../src/services/interstitialVisibility', () => ({
  msSinceLastInterstitial: () => 0,
  isInterstitialVisible: () => false,
}));

import { reduceNavigation, shouldFireHotStart, navPolicyForDay, type NavCounters } from '../src/services/adFrequency';

const FRESH: NavCounters = { navCount: 0, churnCount: 0, lastWasTabSwitch: false };
const QUIET = 999_999;   // well past every quiet floor
const NOISY = 5_000;     // an ad showed 5s ago

/** Walk a route list, returning every ad the walk earned. */
function walk(routes: string[], opts: { dayIndex?: number; aggressive?: boolean; msSinceAd: number }) {
  let s = FRESH;
  const shows: (string | null)[] = [];
  for (let i = 1; i < routes.length; i++) {
    const r = reduceNavigation(s, routes[i - 1], routes[i], opts);
    s = r.next;
    if (r.show) shows.push(r.show);
  }
  return { shows, state: s };
}

const TABS = ['prayer', 'bible', 'plan', 'profile'];
/** n consecutive tab switches, starting from `prayer`. */
function tabHops(n: number): string[] {
  return Array.from({ length: n + 1 }, (_, i) => TABS[i % TABS.length]);
}

describe('day-tiered navigation pacing (Day 1 gentle → Day 2 → Day 3+ aggressive)', () => {
  it('Day 1 (dayIndex 0): zero nav or tab-churn interstitials even after 20 hops, and 90s/60s gentle thresholds', () => {
    expect(navPolicyForDay(0)).toMatchObject({
      navEnabled: false,
      churnEnabled: false,
      hotStartMinBgMs: 60_000,
      minIntervalMs: 90_000,
    });
    const { shows, state } = walk(tabHops(20), { dayIndex: 0, msSinceAd: QUIET });
    expect(shows).toEqual([]);
    expect(state.churnCount).toBe(0);
    expect(state.navCount).toBe(0);
  });

  it('Day 2 (dayIndex 1): fires nav_churn on the 6th switch with 60s quiet', () => {
    expect(walk(tabHops(5), { dayIndex: 1, msSinceAd: QUIET }).shows).toEqual([]);
    expect(walk(tabHops(6), { dayIndex: 1, msSinceAd: QUIET }).shows).toEqual(['nav_churn']);
    expect(walk(tabHops(6), { dayIndex: 1, msSinceAd: 59_000 }).shows).toEqual([]);
    expect(walk(tabHops(12), { dayIndex: 1, msSinceAd: QUIET }).shows).toEqual(['nav_churn', 'nav_churn']);
  });

  it('Day 3+ (dayIndex >= 2): fires nav_churn every 4 screen transitions with 45s quiet (no tab collapsing)', () => {
    expect(navPolicyForDay(2)).toMatchObject({
      navEnabled: true,
      churnEnabled: true,
      churnSwitches: 4,
      churnQuietMs: 45_000,
      minIntervalMs: 45_000,
    });
    // 3 tab hops -> not yet; 4th tab hop -> nav_churn fires!
    const after3 = walk(tabHops(3), { dayIndex: 2, msSinceAd: QUIET });
    expect(after3.shows).toEqual([]);
    expect(after3.state.churnCount).toBe(3);
    expect(after3.state.navCount).toBe(1);   // tab run still collapsed for legacy nav

    expect(walk(tabHops(4), { dayIndex: 2, msSinceAd: 44_999 }).shows).toEqual([]);
    expect(walk(tabHops(4), { dayIndex: 2, msSinceAd: 45_000 }).shows).toEqual(['nav_churn']);
    // 12 pure tab hops -> 3 churn ads (hops 4, 8, 12), legacy nav stays quiet
    expect(walk(tabHops(12), { dayIndex: 2, msSinceAd: QUIET }).shows).toEqual([
      'nav_churn', 'nav_churn', 'nav_churn',
    ]);
  });

  it('stays SILENT inside the quiet window even past the threshold, then fires on the very next hop once clear', () => {
    const { shows, state } = walk(tabHops(20), { dayIndex: 2, msSinceAd: NOISY });
    expect(shows).toEqual([]);
    expect(state.churnCount).toBe(20);  // armed and climbing, not reset
    const r = reduceNavigation(state, 'prayer', 'bible', { dayIndex: 2, msSinceAd: 45_000 });
    expect(r.show).toBe('nav_churn');
    expect(r.next.churnCount).toBe(0);
  });
});

describe('exclusions apply to BOTH counters', () => {
  it('never counts a transition touching a flow screen', () => {
    const { shows, state } = walk(
      ['prayer', 'PrayerFlow', 'prayer', 'PlanDayWalk', 'plan', 'Quiz', 'plan', 'RemoveAds', 'profile'],
      { aggressive: true, msSinceAd: QUIET },
    );
    expect(shows).toEqual([]);
    expect(state.churnCount).toBe(0);
    expect(state.navCount).toBe(0);
  });

  it('an excluded screen breaks the tab run, so the legacy counter stops collapsing', () => {
    // prayer→bible collapses on the second hop; Streak breaks it; the next tab
    // pair is a fresh run and counts again.
    const { state } = walk(['prayer', 'bible', 'plan', 'PrayerFlow', 'plan', 'bible'], {
      aggressive: true, msSinceAd: QUIET,
    });
    expect(state.navCount).toBe(2);     // one per run
    expect(state.churnCount).toBe(3);   // PrayerFlow's two transitions never counted
  });

  it('ignores a no-op transition and the very first route', () => {
    expect(reduceNavigation(FRESH, null, 'prayer', { aggressive: true, msSinceAd: QUIET }).next).toEqual(FRESH);
    expect(reduceNavigation(FRESH, 'prayer', 'prayer', { aggressive: true, msSinceAd: QUIET }).next).toEqual(FRESH);
  });
});

describe('legacy nav rule is unchanged', () => {
  it('fires every 3rd non-tab-run transition for day ≥ 3', () => {
    const { shows } = walk(['prayer', 'Streak', 'prayer', 'Achievement', 'prayer', 'Streak'], {
      aggressive: true, msSinceAd: QUIET,
    });
    expect(shows).toEqual(['nav']);
  });

  it('never fires for a gentle-tier (day 0–2) user', () => {
    const { shows, state } = walk(['prayer', 'Streak', 'prayer', 'Achievement', 'prayer', 'Streak'], {
      aggressive: false, msSinceAd: QUIET,
    });
    expect(shows).toEqual([]);
    expect(state.navCount).toBe(0);
  });

  it('is NOT gated on the churn rule 60s floor', () => {
    const { shows } = walk(['prayer', 'Streak', 'prayer', 'Achievement', 'prayer', 'Streak'], {
      aggressive: true, msSinceAd: NOISY,
    });
    expect(shows).toEqual(['nav']);   // its own floor is the 30s global one, enforced in ads
  });
});

describe('when both rules are due on one transition', () => {
  it('asks for exactly one ad and resets both counters cleanly', () => {
    // 6 non-tab transitions on Day 3+: nav fires at #3 (resetting both counters)
    // and again at #6 — never firing back-to-back on #3 and #4.
    const routes = ['prayer', 'Streak', 'prayer', 'Achievement', 'prayer', 'Streak', 'prayer'];
    let s = FRESH;
    const shows: string[] = [];
    for (let i = 1; i < routes.length; i++) {
      const r = reduceNavigation(s, routes[i - 1], routes[i], { dayIndex: 2, msSinceAd: QUIET });
      s = r.next;
      if (r.show) shows.push(r.show);
    }
    expect(shows).toEqual(['nav', 'nav']);
    expect(s.churnCount).toBe(0);
    expect(s.navCount).toBe(0);
  });

  it('leaves no counter parked above its threshold', () => {
    // 30 transitions of every shape; neither counter may end up stuck at/over
    // its threshold, which would make every later transition try to fire.
    const routes = ['prayer'];
    for (let i = 0; i < 30; i++) routes.push(i % 3 === 0 ? 'Streak' : TABS[i % 4]);
    const { state } = walk(routes, { dayIndex: 2, msSinceAd: QUIET });
    expect(state.navCount).toBeLessThan(3);
    expect(state.churnCount).toBeLessThan(4);
  });
});

describe('hot start: when a foreground-return may show app_open', () => {
  // The 2026-08-14 report: night prayer → Amen → THREE ads. On Android an
  // interstitial is its own activity, so showing one backgrounds the app and
  // closing it foregrounds it — and a ≥30s creative satisfied both the 15s
  // hot-start threshold and the 30s global floor, chaining app_open off every
  // ad close. The adCausedBg veto is what breaks that chain.
  const T = 1_000_000;

  it('never fires when the backgrounding was our own ad — however long the creative ran', () => {
    expect(shouldFireHotStart({ bgAt: T, now: T + 35_000, suppressedUntil: 0, adCausedBg: true })).toBe(false);
    expect(shouldFireHotStart({ bgAt: T, now: T + 600_000, suppressedUntil: 0, adCausedBg: true })).toBe(false);
  });

  it('fires on a genuine backgrounding of ≥15s', () => {
    expect(shouldFireHotStart({ bgAt: T, now: T + 15_000, suppressedUntil: 0, adCausedBg: false })).toBe(true);
    expect(shouldFireHotStart({ bgAt: T, now: T + 120_000, suppressedUntil: 0, adCausedBg: false })).toBe(true);
  });

  it('never fires when the return began on an overlay-card tap — the devotional entry must not open with an ad', () => {
    expect(shouldFireHotStart({ bgAt: T, now: T + 120_000, suppressedUntil: 0, adCausedBg: false, overlayEntry: true })).toBe(false);
    // …and the flag only vetoes; absent/false leaves the decision untouched.
    expect(shouldFireHotStart({ bgAt: T, now: T + 120_000, suppressedUntil: 0, adCausedBg: false, overlayEntry: false })).toBe(true);
  });

  it('stays quiet under 15s — a quick app switch is not a hot start', () => {
    expect(shouldFireHotStart({ bgAt: T, now: T + 14_999, suppressedUntil: 0, adCausedBg: false })).toBe(false);
  });

  it('honours the store-review excursion window', () => {
    expect(shouldFireHotStart({ bgAt: T, now: T + 60_000, suppressedUntil: T + 61_000, adCausedBg: false })).toBe(false);
    // …and an expired window no longer vetoes.
    expect(shouldFireHotStart({ bgAt: T, now: T + 60_000, suppressedUntil: T + 1_000, adCausedBg: false })).toBe(true);
  });

  it('never fires without a background episode at all', () => {
    expect(shouldFireHotStart({ bgAt: null, now: T, suppressedUntil: 0, adCausedBg: false })).toBe(false);
  });
});

describe('reading flows never count (Her Story, False Friends — dev-guide §11d/§11e)', () => {
  const opts = { aggressive: true, msSinceAd: 10 * 60_000 };
  const zero: NavCounters = { navCount: 0, churnCount: 0, lastWasTabSwitch: false };
  it('entering or leaving the story reader and the deck card advances no counter', () => {
    for (const [from, to] of [['prayer', 'Story'], ['Story', 'prayer'], ['FalseFriends', 'FalseFriendsCard'], ['FalseFriendsCard', 'FalseFriends'], ['FalseFriendsCard', 'FalseFriendsDone']]) {
      const r = reduceNavigation({ ...zero, navCount: 2, churnCount: 9 }, from, to, opts);
      expect(r.show).toBeNull();
      expect(r.next.navCount).toBe(2);
      expect(r.next.churnCount).toBe(9);
    }
  });
  it('the browse surfaces still count', () => {
    const r = reduceNavigation({ ...zero, navCount: 2 }, 'prayer', 'FalseFriends', opts);
    expect(r.show).toBe('nav');
    expect(reduceNavigation(zero, 'prayer', 'StoryArchive', opts).next.navCount).toBe(1);
  });
});
