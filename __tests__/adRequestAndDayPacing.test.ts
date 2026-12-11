// Comprehensive regression tests for Dec 11 Ad Request fixes (R1-R4) + R5
// first-ad value exclusion preservation + Day 1 / Day 2 / Day 3+ global pacing.

const mockPlatform = {
  OS: 'ios' as 'android' | 'ios',
  select: <T>(o: Record<string, T>) => (mockPlatform.OS === 'ios' ? (o.ios ?? o.default) : (o.android ?? o.default)),
};

jest.mock('react-native', () => ({
  get Platform() { return mockPlatform; },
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

const loggedEvents: Array<{ name: string; params?: Record<string, unknown> }> = [];
jest.mock('../src/services/firebase', () => ({
  logEvent: (name: string, params?: Record<string, unknown>) => {
    loggedEvents.push({ name, params });
  },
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
  deviceRegion: () => 'US',
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  __resetAdPacingForTest,
  currentMinAdIntervalMs,
  DAY1_AD_INTERVAL_MS,
  DAY2_AD_INTERVAL_MS,
  DAY3_PLUS_AD_INTERVAL_MS,
  minAdIntervalMsForDay,
  setAdPacingDayIndex,
} from '../src/constants/adPacing';
import { __configureAdsForTest, initAds, markFirstAmenCompleted } from '../src/services/ads';
import {
  APP_OPEN_STEP_DOWN_MS,
  __resetAppOpenForTest,
  appOpenOnForeground,
  startAppOpenAd,
} from '../src/services/appOpenAd';
import {
  engineOnShowOpportunity,
  startAdEngine,
  stopAdEngine,
} from '../src/services/adEngine';
import {
  isNetworkError as usIsNetworkError,
  startUsController,
  stopUsController,
  usOnShowOpportunity,
} from '../src/services/usInterstitial';
import {
  __resetInterstitialClockForTest,
  setInterstitialVisible,
} from '../src/services/interstitialVisibility';
import { __resetAdValueStoreForTest, recordPaidValue } from '../src/services/adValueStore';

type Listener = (e?: unknown) => void;
class FakeAd {
  static all: FakeAd[] = [];
  unitId: string;
  listeners = new Map<string, Listener[]>();
  shown = 0;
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
  load() {}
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
  FakeAd.all = [];
  loggedEvents.length = 0;
  await AsyncStorage.clear();
  setInterstitialVisible(false);
  __resetInterstitialClockForTest();
  __resetAdPacingForTest();
  __resetAdValueStoreForTest();
  __resetAppOpenForTest();
  stopAdEngine();
  stopUsController();
});

afterEach(() => {
  __configureAdsForTest({});
  stopAdEngine();
  stopUsController();
  __resetAppOpenForTest();
  __resetAdPacingForTest();
  setInterstitialVisible(false);
  __resetInterstitialClockForTest();
  jest.useRealTimers();
});

describe('Day-tiered global pacing (Day 1 = 90s, Day 2 = 60s, Day 3+ = 45s)', () => {
  it('resolves exact day-tiered intervals from constants/adPacing', () => {
    expect(minAdIntervalMsForDay(0)).toBe(DAY1_AD_INTERVAL_MS);
    expect(minAdIntervalMsForDay(0)).toBe(90_000);
    expect(minAdIntervalMsForDay(1)).toBe(DAY2_AD_INTERVAL_MS);
    expect(minAdIntervalMsForDay(1)).toBe(60_000);
    expect(minAdIntervalMsForDay(2)).toBe(DAY3_PLUS_AD_INTERVAL_MS);
    expect(minAdIntervalMsForDay(2)).toBe(45_000);
    expect(minAdIntervalMsForDay(10)).toBe(45_000);

    setAdPacingDayIndex(0);
    expect(currentMinAdIntervalMs()).toBe(90_000);
    setAdPacingDayIndex(2);
    expect(currentMinAdIntervalMs()).toBe(45_000);
  });
});

describe('R1: iOS returning users NEVER waste preload requests on onboarding_first', () => {
  it('skips preloadOnboarding on returning iOS launches (firstAmenDone=1) and still preloads on fresh installs', async () => {
    mockPlatform.OS = 'ios';
    const requestedUnits: string[] = [];
    const makeFactory = () => ({
      createForAdRequest: (unitId: string) => {
        requestedUnits.push(unitId);
        return new FakeAd(unitId);
      },
    });

    // Returning iOS user (already completed first Amen) -> only 1 regular preload, ZERO onboarding preload
    await AsyncStorage.setItem('ads:firstAmenDone:v1', '1');
    __configureAdsForTest({
      mobileAds: () => ({ initialize: () => Promise.resolve([]) }),
      InterstitialAd: makeFactory(),
      AdEventType,
      AdsConsent: makeConsentMock(),
    });
    await initAds();
    expect(requestedUnits).toHaveLength(1);

    // Fresh iOS install (no first Amen yet) -> 2 requests (onboarding_first + regular preload)
    requestedUnits.length = 0;
    await AsyncStorage.clear();
    __configureAdsForTest({
      mobileAds: () => ({ initialize: () => Promise.resolve([]) }),
      InterstitialAd: makeFactory(),
      AdEventType,
      AdsConsent: makeConsentMock(),
    });
    await initAds();
    expect(requestedUnits).toHaveLength(2);
  });
});

describe('R2 + R5: Android adEngine upgrades $0 safety-net cache slots & preserves first-ad value exclusion', () => {
  it('allows primary/explore to upgrade a $0 slot even when 2-slot cache is full, and omits value on first shown ad', async () => {
    mockPlatform.OS = 'android';
    await AsyncStorage.setItem('ads:firstLaunchYmd', '2026-12-08'); // Day 4 -> ladder active
    recordPaidValue(0.10, new Date('2026-12-10T10:00:00Z'));
    recordPaidValue(0.08, new Date('2026-12-10T11:00:00Z'));

    await startAdEngine({
      Interstitial: { createForAdRequest: (id: string) => new FakeAd(id) },
      AdEventType,
      isAdsRemoved: () => false,
    });

    // Initial wave includes primary (splash_6 $120), day-anchor explore (splash_8 $160,
    // from yesterday's $0.10 peak * 1.5 = $150), and net (splash_0 $0)
    const netAd = FakeAd.all.find((a) => a.unitId.endsWith('/3482477831'))!;
    const primaryAd1 = FakeAd.all.find((a) => a.unitId.endsWith('/4806634966'))!;
    const exploreAd1 = FakeAd.all.find((a) => a.unitId.endsWith('/7458368943'))!;
    expect(netAd).toBeDefined();
    expect(primaryAd1).toBeDefined();
    expect(exploreAd1).toBeDefined();

    // Primary + explore miss once; net ($0) fills; advance 7s so secondary ($60 splash_3) sends & fills!
    primaryAd1.fire('error', { code: 'no-fill' });
    exploreAd1.fire('error', { code: 'no-fill' });
    netAd.fire('loaded');
    jest.advanceTimersByTime(7_000);
    const secondaryAd = FakeAd.all.find((a) => a.unitId.endsWith('/7843861841'))!;
    expect(secondaryAd).toBeDefined();
    secondaryAd.fire('loaded');

    // Cache is now FULL (2 slots: secondary $60 + net $0).
    // Advance 40s past primary/explore retry gap -> R2 MUST allow primary/explore to retry and upgrade the $0 slot!
    const countBeforeRetry = FakeAd.all.length;
    jest.advanceTimersByTime(40_000);
    const newPrimary = FakeAd.all.slice(countBeforeRetry).find((a) => a.unitId.endsWith('/4806634966'));
    expect(newPrimary).toBeDefined();

    // Primary ($120) fills -> evicts the $0 net slot and wins the next show!
    newPrimary!.fire('loaded');
    setAdPacingDayIndex(2); // Day 3+ -> 45s floor
    jest.advanceTimersByTime(50_000);
    expect(engineOnShowOpportunity('prayer_end')).toBe(true);
    expect(newPrimary!.shown).toBe(1);

    // R5 preserved: very first shown ad omits value in ad_impression_custom
    newPrimary!.fire('paid', { value: 0.12, currency: 'USD', precision: 3 });
    const customEv = loggedEvents.find((e) => e.name === 'ad_impression_custom');
    expect(customEv?.params).toMatchObject({ value_omitted: 'first_open_ad' });
    expect(customEv?.params?.value).toBeUndefined();
  });
});

describe('R3: Android AppOpenAd waits for First-Amen unlock & steps down in 400ms', () => {
  it('skips preloading until unlocked, then steps down 001 -> 002 in 400ms', () => {
    mockPlatform.OS = 'android';
    let unlocked = false;
    const requested: string[] = [];
    let lastAd: FakeAd | null = null;
    const FakeAppOpenAd = {
      createForAdRequest: (id: string) => {
        requested.push(id);
        lastAd = new FakeAd(id);
        return lastAd;
      },
    };

    startAppOpenAd({
      AppOpenAd: FakeAppOpenAd,
      AdEventType,
      isAdsRemoved: () => false,
      isUnlocked: () => unlocked,
    });
    expect(requested).toHaveLength(0);

    // Unlocking via first Amen enables preload immediately on foreground refresh
    unlocked = true;
    appOpenOnForeground();
    expect(requested).toHaveLength(1);

    // No-fill steps down within APP_OPEN_STEP_DOWN_MS (400ms), well inside 4s cold-start window
    lastAd!.fire('error', { code: 'no-fill' });
    jest.advanceTimersByTime(APP_OPEN_STEP_DOWN_MS + 50);
    expect(requested).toHaveLength(2);
  });

  it('ads.markFirstAmenCompleted() triggers App Open preload once initialized', async () => {
    mockPlatform.OS = 'android';
    const appOpenRequests: string[] = [];
    __configureAdsForTest({
      mobileAds: () => ({ initialize: () => Promise.resolve([]) }),
      InterstitialAd: { createForAdRequest: (id: string) => new FakeAd(id) },
      AppOpenAd: {
        createForAdRequest: (id: string) => {
          appOpenRequests.push(id);
          return new FakeAd(id);
        },
      },
      AdEventType,
      AdsConsent: makeConsentMock(),
    });
    await initAds();
    expect(appOpenRequests).toHaveLength(0);

    markFirstAmenCompleted();
    expect(appOpenRequests).toHaveLength(1);
  });
});

describe('R4: iOS US ladder requests unit0 immediately on fill-wait and treats offline as network error', () => {
  it('recognizes offline errors without counting a no-fill strike', () => {
    expect(usIsNetworkError({ code: 'offline', message: 'device is offline' })).toBe(true);
    expect(usIsNetworkError({ code: 'no-fill', message: 'no fill' })).toBe(false);
  });

  it('requests unit0 immediately on cold_start fill-wait instead of waiting 3s UNIT0_EMPTY_DELAY_MS', async () => {
    mockPlatform.OS = 'ios';
    const today = '2026-12-11';
    await AsyncStorage.setItem(
      'us:ad:state:v1',
      JSON.stringify({ day: today, impr: [80], unit1Blocked: true, unit1NoFill: 3, window: { lo: 5, hi: 6 }, established: true }),
    );
    await startUsController({
      Interstitial: { createForAdRequest: (id: string) => new FakeAd(id) },
      AdEventType,
      isAdsRemoved: () => false,
    });
    // Before fill-wait: established window only requested lo (unit5) — NOT unit0 (9512513187)
    expect(FakeAd.all.some((a) => a.unitId.endsWith('/9512513187'))).toBe(false);

    // Cold-start asks with waitForFillMs = 4000 -> unit0 MUST fire immediately without waiting 3s!
    expect(usOnShowOpportunity('cold_start', 4_000)).toBe(false);
    expect(FakeAd.all.some((a) => a.unitId.endsWith('/9512513187'))).toBe(true);
  });
});
