// Regression suite for the First-Amen Ad Gate (owner 2026-12-11):
//   1. Brand-new installs see ZERO ads during onboarding or anywhere in the app
//      prior to their very first Amen (while SDK init & ad preloading still run
//      in the background so the first ad is ready the instant they tap Amen).
//   2. Calling markFirstAmenCompleted() unlocks the gate once (returning true
//      only on the false -> true transition), persists '1', and allows the
//      dedicated first-open interstitial to present immediately.
//   3. Pre-upgrade returning users (existing prayer records, prior first ad, or
//      onboarding completed on an earlier calendar day) auto-migrate unlocked.
//   4. Story placements ('story_step' / 'story_end') present cleanly once the
//      gate is unlocked and the 60s global floor has elapsed.

const mockPlatform = {
  OS: 'ios' as 'android' | 'ios',
  select: <T>(o: Record<string, T>) => o.ios ?? o.default,
};

jest.mock('react-native', () => ({
  get Platform() {
    return mockPlatform;
  },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  InteractionManager: {
    runAfterInteractions: (cb: () => void) => {
      cb();
      return { cancel: () => {} };
    },
  },
  NativeModules: {},
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));

jest.mock('../src/services/firebase', () => ({
  logEvent: jest.fn(),
  setUserProps: jest.fn(),
}));

jest.mock('../src/services/att', () => ({
  ensureAttRequested: () => Promise.resolve('granted'),
}));

jest.mock('../src/services/adRevenueConfig', () => ({
  hydrateAdRevenueConfig: () => Promise.resolve(),
  refreshAdRevenueConfig: () => Promise.resolve(),
  isFirstRun: () => false,
  shouldLogManualAdImpression: () => false,
}));

jest.mock('../src/services/adWatchdog', () => ({
  installAdWatchdog: () => {},
  checkAdDeathOnLaunch: () => Promise.resolve(null),
}));

jest.mock('../src/services/deviceRegion', () => ({
  deviceRegion: () => 'GB',
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  __configureAdsForTest,
  initAds,
  isFirstAmenAdUnlocked,
  markFirstAmenCompleted,
  maybeShowInterstitial,
  maybeShowOnboardingInterstitial,
  resolveFirstAmenUnlockFromStorage,
  showInterstitialAfterNavigation,
} from '../src/services/ads';
import {
  __resetInterstitialClockForTest,
  setInterstitialVisible,
} from '../src/services/interstitialVisibility';
import { MIN_AD_INTERVAL_MS } from '../src/constants/adPacing';

type Listener = (e?: unknown) => void;
class FakeAd {
  static all: FakeAd[] = [];
  unitId: string;
  listeners = new Map<string, Listener[]>();
  shown = 0;
  loaded = false;
  constructor(unitId: string) {
    this.unitId = unitId;
    FakeAd.all.push(this);
  }
  addAdEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
    return () => {
      this.listeners.set(type, (this.listeners.get(type) ?? []).filter((f) => f !== fn));
    };
  }
  load() {
    this.loaded = true;
    this.fire('loaded');
  }
  show() {
    this.shown += 1;
    return Promise.resolve();
  }
  fire(type: string, e?: unknown) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(e);
  }
}

const AdEventType = {
  LOADED: 'loaded',
  ERROR: 'error',
  CLOSED: 'closed',
  OPENED: 'opened',
  PAID: 'paid',
};

const notRequiredConsent = {
  status: 'NOT_REQUIRED',
  canRequestAds: true,
  privacyOptionsRequirementStatus: 'NOT_REQUIRED',
};

function makeConsentMock() {
  return {
    requestInfoUpdate: jest.fn(() => Promise.resolve(notRequiredConsent)),
    loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(notRequiredConsent)),
    getConsentInfo: jest.fn(() => Promise.resolve(notRequiredConsent)),
    getTCString: jest.fn(() => Promise.resolve(null)),
    getGdprApplies: jest.fn(() => Promise.resolve(false)),
    reset: jest.fn(),
  };
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-11T10:00:00Z'));
  mockPlatform.OS = 'ios';
  FakeAd.all = [];
  await AsyncStorage.clear();
  setInterstitialVisible(false);
  __resetInterstitialClockForTest();
  __configureAdsForTest({
    mobileAds: () => ({ initialize: () => Promise.resolve([]) }),
    InterstitialAd: { createForAdRequest: (unitId: string) => new FakeAd(unitId) },
    AdEventType,
    AdsConsent: makeConsentMock(),
  });
});

afterEach(() => {
  __configureAdsForTest({});
  setInterstitialVisible(false);
  __resetInterstitialClockForTest();
  jest.useRealTimers();
});

describe('resolveFirstAmenUnlockFromStorage (pure migration & gating)', () => {
  it('locks a brand-new Day-0 install and persists 0', () => {
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: null,
        rawPrayer: null,
        rawFirstAd: null,
        rawOnboardingDone: null,
        rawFirstLaunchYmd: null,
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: false, persistValue: '0' });
  });

  it('keeps a Day-0 user locked after onboarding today until she taps Amen', () => {
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: null,
        rawPrayer: null,
        rawFirstAd: null,
        rawOnboardingDone: '1',
        rawFirstLaunchYmd: '2026-12-11',
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: false, persistValue: '0' });
  });

  it('keeps a user with persisted 0 locked even on a later calendar day if still no prayer', () => {
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: '0',
        rawPrayer: null,
        rawFirstAd: null,
        rawOnboardingDone: '1',
        rawFirstLaunchYmd: '2026-12-10',
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: false, persistValue: null });
  });

  it('unlocks when persisted flag is 1', () => {
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: '1',
        rawPrayer: null,
        rawFirstAd: null,
        rawOnboardingDone: null,
        rawFirstLaunchYmd: null,
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: true, persistValue: null });
  });

  it('auto-unlocks pre-upgrade users with completed prayer records (or cloud restore over 0)', () => {
    const prayerJson = JSON.stringify({ '2026-12-10': { m: true, e: false } });
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: '0',
        rawPrayer: prayerJson,
        rawFirstAd: null,
        rawOnboardingDone: '1',
        rawFirstLaunchYmd: '2026-12-10',
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: true, persistValue: '1' });
  });

  it('auto-unlocks pre-upgrade users who already saw an ad or finished onboarding on a prior day', () => {
    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: null,
        rawPrayer: null,
        rawFirstAd: '1',
        rawOnboardingDone: '1',
        rawFirstLaunchYmd: '2026-12-11',
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: true, persistValue: '1' });

    expect(
      resolveFirstAmenUnlockFromStorage({
        rawFlag: null,
        rawPrayer: null,
        rawFirstAd: null,
        rawOnboardingDone: '1',
        rawFirstLaunchYmd: '2026-12-09',
        todayYmd: '2026-12-11',
      }),
    ).toEqual({ unlocked: true, persistValue: '1' });
  });
});

describe('First-Amen Ad Gate integration (preload before Amen, show only after Amen)', () => {
  it('preloads ads on fresh install, suppresses all shows prior to first Amen, then fires onboarding_first on Amen and story ads after', async () => {
    await initAds();

    // Ads are preloaded and ready, yet the gate is locked.
    expect(isFirstAmenAdUnlocked()).toBe(false);
    expect(FakeAd.all.length).toBeGreaterThanOrEqual(2);

    // Every ad opportunity before first Amen is strictly suppressed.
    expect(maybeShowOnboardingInterstitial()).toBe(false);
    maybeShowInterstitial('mood_verse');
    maybeShowInterstitial('story_step');
    maybeShowInterstitial('app_open');
    showInterstitialAfterNavigation('story_end');
    jest.advanceTimersByTime(1_000);
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(0);

    // First Amen unlocks once and immediately serves the preloaded first-open unit.
    expect(markFirstAmenCompleted()).toBe(true);
    expect(markFirstAmenCompleted()).toBe(false); // idempotent
    expect(isFirstAmenAdUnlocked()).toBe(true);
    expect(await AsyncStorage.getItem('ads:firstAmenDone:v1')).toBe('1');

    expect(maybeShowOnboardingInterstitial()).toBe(true);
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(1);

    // Close the first ad; inside the 60s floor, story_step still respects pacing.
    const firstShown = FakeAd.all.find((a) => a.shown === 1)!;
    firstShown.fire('closed');
    maybeShowInterstitial('story_step');
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(1);

    // After the 60s global floor, reading Bible Stories triggers story_step cleanly.
    jest.advanceTimersByTime(MIN_AD_INTERVAL_MS + 1_000);
    maybeShowInterstitial('story_step');
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(2);

    // Close and advance another 60s -> Next Episode triggers story_end via after-navigation settle.
    const secondShown = FakeAd.all.find((a) => a !== firstShown && a.shown === 1)!;
    secondShown.fire('closed');
    jest.advanceTimersByTime(MIN_AD_INTERVAL_MS + 1_000);
    showInterstitialAfterNavigation('story_end');
    jest.advanceTimersByTime(600);
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(3);
  });
});
