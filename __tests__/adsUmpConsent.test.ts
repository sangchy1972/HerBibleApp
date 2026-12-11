// Regression suite for the non-EEA NPA ("Personalization disabled") CMP/UMP
// root causes fixed on 2026-12-06:
//  1. Android fresh installs must NEVER fire MobileAds.initialize() or ad
//     requests while AdsConsent.requestInfoUpdate() is still in flight
//     (ConsentStatus.UNKNOWN / canRequestAds=false downgraded ~20% of newbie &
//     probe requests to "Personalization disabled").
//  2. Transient cold-start `null-activity` / DNS rejections on requestInfoUpdate
//     recover via fast retry (800ms) instead of leaving UMP uninitialized.
//  3. Non-EEA users (`status: NOT_REQUIRED`, `privacyOptionsRequirementStatus:
//     NOT_REQUIRED`) carrying a stale VPN/backup `IABTCF_TCString` or
//     `IABTCF_gdprApplies=true` have it purged via `AdsConsent.reset()` +
//     re-fetch BEFORE any ad request goes out — while EEA users (`REQUIRED`)
//     are NEVER reset.
//  4. If UMP fails completely at cold start, the held stack recovers
//     automatically via the in-session retry timer (5s) without needing an app
//     background/foreground transition.
//  5. Returning Android users with clean cached `canRequestAds=true` take the
//     1.2s fast-path even when the background UMP refresh is slow.

const mockPlatform = {
  OS: 'android' as 'android' | 'ios',
  select: <T>(o: Record<string, T>) => o.android ?? o.default,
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

const loggedEvents: Array<{ name: string; params?: Record<string, unknown> }> = [];
jest.mock('../src/services/firebase', () => ({
  logEvent: (name: string, params?: Record<string, unknown>) => {
    loggedEvents.push({ name, params });
  },
  setUserProps: () => {},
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

import {
  __configureAdsForTest,
  adsInitialized,
  initAds,
} from '../src/services/ads';
import { stopAdEngine } from '../src/services/adEngine';
import { stopAppOpenAd } from '../src/services/appOpenAd';

const AdEventType = {
  LOADED: 'loaded',
  ERROR: 'error',
  CLOSED: 'closed',
  OPENED: 'opened',
  PAID: 'paid',
};

function makeFakeAdFactory(log: Array<{ unitId: string; options: unknown }>) {
  return {
    createForAdRequest: (unitId: string, options: unknown) => {
      log.push({ unitId, options });
      return {
        addAdEventListener: () => () => {},
        load: () => {},
        show: () => Promise.resolve(),
      };
    },
  };
}

async function flushMicrotasks(rounds = 12): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await Promise.resolve();
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-06T12:00:00Z'));
  mockPlatform.OS = 'android';
  loggedEvents.length = 0;
});

afterEach(() => {
  __configureAdsForTest({});
  stopAdEngine();
  stopAppOpenAd();
  jest.useRealTimers();
});

describe('CMP / UMP non-EEA NPA protection', () => {
  it('Android fresh install waits for UMP requestInfoUpdate before initializing GMA or firing ad requests, and never passes npa=1', async () => {
    let initCalls = 0;
    const adRequests: Array<{ unitId: string; options: unknown }> = [];
    let consentState = {
      status: 'UNKNOWN',
      canRequestAds: false,
      privacyOptionsRequirementStatus: 'UNKNOWN',
    };
    let resolveInfoUpdate!: (v: typeof consentState) => void;

    const AdsConsent = {
      requestInfoUpdate: jest.fn(
        () =>
          new Promise<typeof consentState>((r) => {
            resolveInfoUpdate = r;
          }),
      ),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(consentState)),
      getConsentInfo: jest.fn(() => Promise.resolve(consentState)),
      getTCString: jest.fn(() => Promise.resolve(null)),
      getGdprApplies: jest.fn(() => Promise.resolve(false)),
      reset: jest.fn(),
    };

    __configureAdsForTest({
      mobileAds: () => ({
        initialize: () => {
          initCalls += 1;
          return Promise.resolve([]);
        },
      }),
      InterstitialAd: makeFakeAdFactory(adRequests),
      AppOpenAd: makeFakeAdFactory(adRequests),
      AdEventType,
      AdsConsent,
    });

    const p = initAds();
    await flushMicrotasks(20);

    // While requestInfoUpdate is still pending on a fresh install, ZERO GMA init
    // or ad requests may escape in ConsentStatus.UNKNOWN!
    expect(AdsConsent.requestInfoUpdate).toHaveBeenCalledTimes(1);
    expect(initCalls).toBe(0);
    expect(adRequests.length).toBe(0);
    expect(adsInitialized()).toBe(false);

    // UMP server responds: non-EEA user (NOT_REQUIRED, canRequestAds: true).
    consentState = {
      status: 'NOT_REQUIRED',
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    };
    resolveInfoUpdate(consentState);
    await p;
    await flushMicrotasks(10);

    expect(initCalls).toBe(1);
    expect(adsInitialized()).toBe(true);
    expect(adRequests.length).toBeGreaterThan(0);
    for (const req of adRequests) {
      expect(req.options).toEqual({});
    }
    expect(AdsConsent.reset).not.toHaveBeenCalled();
  });

  it('recovers from a transient cold-start null-activity rejection via 800ms fast retry', async () => {
    let initCalls = 0;
    const adRequests: Array<{ unitId: string; options: unknown }> = [];
    let attempts = 0;
    let consentState = {
      status: 'UNKNOWN',
      canRequestAds: false,
      privacyOptionsRequirementStatus: 'UNKNOWN',
    };

    const AdsConsent = {
      requestInfoUpdate: jest.fn(() => {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(new Error('null-activity'));
        }
        consentState = {
          status: 'NOT_REQUIRED',
          canRequestAds: true,
          privacyOptionsRequirementStatus: 'NOT_REQUIRED',
        };
        return Promise.resolve(consentState);
      }),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(consentState)),
      getConsentInfo: jest.fn(() => Promise.resolve(consentState)),
      getTCString: jest.fn(() => Promise.resolve(null)),
      getGdprApplies: jest.fn(() => Promise.resolve(false)),
      reset: jest.fn(),
    };

    __configureAdsForTest({
      mobileAds: () => ({
        initialize: () => {
          initCalls += 1;
          return Promise.resolve([]);
        },
      }),
      InterstitialAd: makeFakeAdFactory(adRequests),
      AppOpenAd: makeFakeAdFactory(adRequests),
      AdEventType,
      AdsConsent,
    });

    const p = initAds();
    await flushMicrotasks(15);
    expect(attempts).toBe(1);
    expect(initCalls).toBe(0);

    jest.advanceTimersByTime(850);
    await p;
    await flushMicrotasks(10);

    expect(attempts).toBe(2);
    expect(initCalls).toBe(1);
    expect(adsInitialized()).toBe(true);
    expect(adRequests.length).toBeGreaterThan(0);
  });

  it('purges stale VPN/backup IABTCF_TCString when UMP confirms NOT_REQUIRED, before any ad request fires', async () => {
    const callOrder: string[] = [];
    let tcString: string | null = 'CPstaleEuropeanVpnString==';
    let gdprApplies = true;
    const notRequired = {
      status: 'NOT_REQUIRED',
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    };

    const AdsConsent = {
      requestInfoUpdate: jest.fn(() => {
        callOrder.push('requestInfoUpdate');
        return Promise.resolve(notRequired);
      }),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(notRequired)),
      getConsentInfo: jest.fn(() => Promise.resolve(notRequired)),
      getTCString: jest.fn(() => Promise.resolve(tcString)),
      getGdprApplies: jest.fn(() => Promise.resolve(gdprApplies)),
      reset: jest.fn(() => {
        callOrder.push('reset');
        tcString = null;
        gdprApplies = false;
      }),
    };

    __configureAdsForTest({
      mobileAds: () => ({
        initialize: () => {
          callOrder.push('gma_initialize');
          return Promise.resolve([]);
        },
      }),
      InterstitialAd: {
        createForAdRequest: () => {
          callOrder.push('ad_request');
          return { addAdEventListener: () => () => {}, load: () => {}, show: () => Promise.resolve() };
        },
      },
      AdEventType,
      AdsConsent,
    });

    await initAds();
    await flushMicrotasks(10);

    expect(AdsConsent.reset).toHaveBeenCalledTimes(1);
    expect(AdsConsent.requestInfoUpdate).toHaveBeenCalledTimes(2);
    expect(callOrder.indexOf('reset')).toBeGreaterThan(-1);
    expect(callOrder.indexOf('reset')).toBeLessThan(callOrder.indexOf('gma_initialize'));
    expect(callOrder.indexOf('gma_initialize')).toBeLessThan(callOrder.indexOf('ad_request'));
    expect(loggedEvents.some((e) => e.name === 'ump_stale_tcf_cleared')).toBe(true);
  });

  it('NEVER calls AdsConsent.reset() for EEA users where privacyOptionsRequirementStatus is REQUIRED', async () => {
    const eeaObtained = {
      status: 'OBTAINED',
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'REQUIRED',
    };

    const AdsConsent = {
      requestInfoUpdate: jest.fn(() => Promise.resolve(eeaObtained)),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(eeaObtained)),
      getConsentInfo: jest.fn(() => Promise.resolve(eeaObtained)),
      getTCString: jest.fn(() => Promise.resolve('CPvalidEeaConsent==')),
      getGdprApplies: jest.fn(() => Promise.resolve(true)),
      reset: jest.fn(),
    };

    __configureAdsForTest({
      mobileAds: () => ({ initialize: () => Promise.resolve([]) }),
      InterstitialAd: makeFakeAdFactory([]),
      AdEventType,
      AdsConsent,
    });

    await initAds();
    await flushMicrotasks(10);

    expect(AdsConsent.reset).not.toHaveBeenCalled();
    expect(adsInitialized()).toBe(true);
  });

  it('holds ad stack on offline cold start and recovers automatically via in-session 5s retry without backgrounding', async () => {
    let initCalls = 0;
    let online = false;
    let consentState = {
      status: 'UNKNOWN',
      canRequestAds: false,
      privacyOptionsRequirementStatus: 'UNKNOWN',
    };

    const AdsConsent = {
      requestInfoUpdate: jest.fn(() => {
        if (!online) return Promise.reject(new Error('network-error'));
        consentState = {
          status: 'NOT_REQUIRED',
          canRequestAds: true,
          privacyOptionsRequirementStatus: 'NOT_REQUIRED',
        };
        return Promise.resolve(consentState);
      }),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(consentState)),
      getConsentInfo: jest.fn(() => Promise.resolve(consentState)),
      getTCString: jest.fn(() => Promise.resolve(null)),
      getGdprApplies: jest.fn(() => Promise.resolve(false)),
      reset: jest.fn(),
    };

    __configureAdsForTest({
      mobileAds: () => ({
        initialize: () => {
          initCalls += 1;
          return Promise.resolve([]);
        },
      }),
      InterstitialAd: makeFakeAdFactory([]),
      AdEventType,
      AdsConsent,
    });

    const p = initAds();
    await flushMicrotasks(15);
    // Advance past the 800ms fast retry while still offline.
    jest.advanceTimersByTime(900);
    await p;
    await flushMicrotasks(10);

    // Held cleanly — zero unconsented/NPA ad requests fired while offline!
    expect(initCalls).toBe(0);
    expect(adsInitialized()).toBe(false);
    expect(loggedEvents.some((e) => e.name === 'ads_held_for_consent')).toBe(true);

    // Network comes back while user stays in foreground — 5s session retry fires!
    online = true;
    jest.advanceTimersByTime(5100);
    await flushMicrotasks(25);

    expect(initCalls).toBe(1);
    expect(adsInitialized()).toBe(true);
  });

  it('returning Android user with clean cached canRequestAds=true takes 1.2s fast-path on slow UMP refresh', async () => {
    let initCalls = 0;
    const cachedReady = {
      status: 'NOT_REQUIRED',
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    };

    const AdsConsent = {
      // Simulate a very slow 5s UMP endpoint on a returning launch.
      requestInfoUpdate: jest.fn(
        () => new Promise((r) => setTimeout(() => r(cachedReady), 5000)),
      ),
      loadAndShowConsentFormIfRequired: jest.fn(() => Promise.resolve(cachedReady)),
      getConsentInfo: jest.fn(() => Promise.resolve(cachedReady)),
      getTCString: jest.fn(() => Promise.resolve(null)),
      getGdprApplies: jest.fn(() => Promise.resolve(false)),
      reset: jest.fn(),
    };

    __configureAdsForTest({
      mobileAds: () => ({
        initialize: () => {
          initCalls += 1;
          return Promise.resolve([]);
        },
      }),
      InterstitialAd: makeFakeAdFactory([]),
      AdEventType,
      AdsConsent,
    });

    const p = initAds();
    await flushMicrotasks(15);
    jest.advanceTimersByTime(1250);
    await p;
    await flushMicrotasks(10);

    expect(initCalls).toBe(1);
    expect(adsInitialized()).toBe(true);

    // Let the background 5s timer finish cleanly.
    jest.advanceTimersByTime(4000);
    await flushMicrotasks(10);
  });
});
