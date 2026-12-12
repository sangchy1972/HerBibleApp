import fs from 'fs';
import path from 'path';
import { AppState, Platform } from 'react-native';
import {
  __resetAdPreloaderForTest,
  activePreloaderBufferBudget,
  hasPreloadedAd,
  isNativePreloaderSupported,
  notifyPreloadersFirstAmenUnlocked,
  POOL_ANDROID_APP_OPEN_NET,
  POOL_ANDROID_APP_OPEN_TOP,
  POOL_ANDROID_INT_NET,
  POOL_IOS_INT_NET,
  POOL_IOS_INT_ONBOARDING,
  startAdPreloaders,
  stopAllAdPreloaders,
  tryShowPreloadedAd,
  tryShowPreloadedAppOpen,
  tryShowPreloadedInterstitial,
  tryShowPreloadedIosOnboarding,
} from '../src/services/adPreloader';
import { __resetInterstitialClockForTest, isInterstitialVisible } from '../src/services/interstitialVisibility';
import * as firebase from '../src/services/firebase';
import * as adRevenue from '../src/services/adRevenue';

jest.mock('../src/services/firebase', () => ({
  logEvent: jest.fn(),
  setUserProps: jest.fn(),
}));

jest.mock('../src/services/adRevenue', () => ({
  normalizeValue: jest.fn((v: any) => (typeof v === 'number' ? v : Number(v) || 0)),
  onAdPaid: jest.fn(),
}));

jest.mock('../src/services/adValueStore', () => ({
  recordPaidValue: jest.fn(),
}));

jest.mock('../src/services/deviceRegion', () => ({
  deviceRegion: jest.fn(() => 'US'),
}));

const AdFormat = {
  APP_OPEN: 'appOpen',
  INTERSTITIAL: 'interstitial',
};

const AdEventType = {
  OPENED: 'opened',
  CLOSED: 'closed',
  ERROR: 'error',
  PAID: 'paid',
};

function makeFakePool(config: any) {
  const listeners = new Set<(ev: any) => void>();
  let availCount = 0;
  let nextPollResult: any = { status: 'empty' };
  const pool = {
    poolId: config.poolId,
    formats: config.formats,
    resolved: { ...config, effectiveBufferSize: config.bufferSize ?? 1, degraded: false, degradeReasons: [] },
    getAvailability: jest.fn(async () => ({ available: availCount > 0, observedCount: availCount })),
    poll: jest.fn(async () => {
      if (nextPollResult?.status === 'filled') {
        availCount = Math.max(0, availCount - 1);
      }
      return nextPollResult;
    }),
    addListener: jest.fn((fn: (ev: any) => void) => {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    }),
    destroy: jest.fn(),
    // Test helpers
    __emitAvailable: (count = 1) => {
      availCount = count;
      listeners.forEach((fn) => fn({ type: 'available', poolId: config.poolId, responseId: 'resp-1' }));
    },
    __emitExhausted: () => {
      availCount = 0;
      listeners.forEach((fn) => fn({ type: 'exhausted', poolId: config.poolId }));
    },
    __setPollResult: (r: any) => { nextPollResult = r; },
  };
  return pool;
}

function makeFakePolledAd(stale = false) {
  const map = new Map<string, Set<(e?: any) => void>>();
  let destroyed = false;
  const ad = {
    format: AdFormat.INTERSTITIAL,
    isStaleByPolicy: jest.fn(() => stale),
    show: jest.fn(async () => {}),
    destroy: jest.fn(() => {
      destroyed = true;
      map.clear();
    }),
    addAdEventListener: jest.fn((type: string, fn: (e?: any) => void) => {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type)!.add(fn);
      return () => { map.get(type)?.delete(fn); };
    }),
    __emit: (type: string, payload?: any) => {
      if (destroyed) return;
      map.get(type)?.forEach((fn) => fn(payload));
    },
    __isDestroyed: () => destroyed,
  };
  return ad;
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe('adPreloader — Official Google Mobile Ads Preloading API (AdPools)', () => {
  const origOs = Platform.OS;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    __resetAdPreloaderForTest();
    __resetInterstitialClockForTest();
    if (AppState) (AppState as any).currentState = 'active';
  });

  afterEach(() => {
    __resetAdPreloaderForTest();
    (Platform as any).OS = origOs;
    jest.useRealTimers();
  });

  test('no-ops cleanly when native fullscreenPreloadFormats is unavailable', async () => {
    const createMock = jest.fn();
    startAdPreloaders({
      AdPools: { create: createMock, destroyAll: jest.fn() },
      AdPoolPresets: { fullscreen: jest.fn() },
      AdFormat,
      AdEventType,
      getAdCapabilities: () => ({ fullscreenPreloadFormats: { appOpen: 'unavailable', interstitial: 'unavailable' } }),
      isAdsRemoved: () => false,
      isFirstAmenUnlocked: () => true,
    });
    await flush();
    expect(isNativePreloaderSupported('interstitial')).toBe(false);
    expect(createMock).not.toHaveBeenCalled();
  });

  test('Android: respects <= 6 buffer cap, defers App Open preloader until First Amen, and honors R5 first-ad value exclusion', async () => {
    (Platform as any).OS = 'android';
    const createdPools = new Map<string, ReturnType<typeof makeFakePool>>();
    const AdPools = {
      create: jest.fn(async (cfg: any) => {
        const p = makeFakePool(cfg);
        createdPools.set(cfg.poolId, p);
        return p;
      }),
      destroyAll: jest.fn(),
    };
    const AdPoolPresets = {
      fullscreen: jest.fn((format: string, adUnitId: string, opts: any) => ({
        formats: [format],
        adUnitId,
        ...opts,
      })),
    };

    let unlocked = false;
    let firstAdConsumed = false;
    const onFillAvailable = jest.fn();

    startAdPreloaders({
      AdPools,
      AdPoolPresets,
      AdFormat,
      AdEventType,
      getAdCapabilities: () => ({ backend: 'android-next-gen', fullscreenPreloadFormats: { appOpen: 'supported', interstitial: 'supported' } }),
      isAdsRemoved: () => false,
      isFirstAmenUnlocked: () => unlocked,
      consumeAndroidFirstOpenAdFlag: () => {
        if (!firstAdConsumed) { firstAdConsumed = true; return true; }
        return false;
      },
      onFillAvailable,
    });
    await flush();

    // Pre-Amen: only Android interstitial net pool (bufferSize 2) is created; App Open held back.
    expect(createdPools.has(POOL_ANDROID_INT_NET)).toBe(true);
    expect(createdPools.has(POOL_ANDROID_APP_OPEN_TOP)).toBe(false);
    expect(activePreloaderBufferBudget()).toBeLessThanOrEqual(4);

    // Unlock First Amen -> App Open pool spins up, still strictly <= 6 cap.
    unlocked = true;
    notifyPreloadersFirstAmenUnlocked();
    await flush();
    expect(createdPools.has(POOL_ANDROID_APP_OPEN_TOP)).toBe(true);
    expect(activePreloaderBufferBudget()).toBeLessThanOrEqual(4);

    // Emit available on interstitial pool -> synchronous availability flips true
    const intPool = createdPools.get(POOL_ANDROID_INT_NET)!;
    const ad = makeFakePolledAd(false);
    intPool.__setPollResult({ status: 'filled', ad });
    intPool.__emitAvailable(1);
    expect(hasPreloadedAd(POOL_ANDROID_INT_NET)).toBe(true);
    expect(onFillAvailable).toHaveBeenCalledWith(POOL_ANDROID_INT_NET, 'interstitial');

    // Show preloaded interstitial -> claims synchronously, polls + shows, preserves PAID past CLOSED
    const claimed = tryShowPreloadedInterstitial('prayer_end', { bypassInterval: true });
    expect(claimed).toBe(true);
    expect(isInterstitialVisible()).toBe(true);
    await flush();

    expect(ad.show).toHaveBeenCalledTimes(1);
    ad.__emit(AdEventType.OPENED);
    ad.__emit(AdEventType.CLOSED);
    expect(isInterstitialVisible()).toBe(false);
    // Deferred destroy keeps PAID listener alive after CLOSED
    expect(ad.__isDestroyed()).toBe(false);

    // Post-dismiss PAID arrives -> emits onAdPaid + R5 value_omitted on ad_impression_custom, THEN destroys cleanly
    ad.__emit(AdEventType.PAID, { value: 0.12, currency: 'USD', precision: 3 });
    expect(adRevenue.onAdPaid).toHaveBeenCalledWith(
      expect.objectContaining({ value: 0.12, currency: 'USD', format: 'interstitial' }),
    );
    expect(firebase.logEvent).toHaveBeenCalledWith(
      'ad_impression_custom',
      expect.objectContaining({ path: 'preloader', value_omitted: 'first_open_ad' }),
    );
    expect(ad.__isDestroyed()).toBe(true);

    // App Open preloader shows on cold_start
    const appOpenPool = createdPools.get(POOL_ANDROID_APP_OPEN_TOP)!;
    const appOpenAd = makeFakePolledAd(false);
    appOpenAd.format = AdFormat.APP_OPEN;
    appOpenPool.__setPollResult({ status: 'filled', ad: appOpenAd });
    appOpenPool.__emitAvailable(1);
    jest.advanceTimersByTime(120_000);
    expect(tryShowPreloadedAppOpen('cold_start')).toBe(true);
    await flush();
    expect(appOpenAd.show).toHaveBeenCalledTimes(1);

    stopAllAdPreloaders();
    expect(AdPools.destroyAll).toHaveBeenCalled();
  });

  test('evicts stale preloaded ad safely, reverts visibility, and triggers onMiss fallback', async () => {
    (Platform as any).OS = 'ios';
    const createdPools = new Map<string, ReturnType<typeof makeFakePool>>();
    startAdPreloaders({
      AdPools: {
        create: jest.fn(async (cfg: any) => {
          const p = makeFakePool(cfg);
          createdPools.set(cfg.poolId, p);
          return p;
        }),
        destroyAll: jest.fn(),
      },
      AdPoolPresets: {
        fullscreen: jest.fn((format: string, adUnitId: string, opts: any) => ({ formats: [format], adUnitId, ...opts })),
      },
      AdFormat,
      AdEventType,
      getAdCapabilities: () => ({ backend: 'ios', fullscreenPreloadFormats: { appOpen: 'experimental', interstitial: 'experimental' } }),
      isAdsRemoved: () => false,
      isFirstAmenUnlocked: () => false,
    });
    await flush();

    expect(createdPools.has(POOL_IOS_INT_NET)).toBe(true);
    expect(createdPools.has(POOL_IOS_INT_ONBOARDING)).toBe(true);
    expect(activePreloaderBufferBudget()).toBeLessThanOrEqual(4);

    const iosPool = createdPools.get(POOL_IOS_INT_NET)!;
    const staleAd = makeFakePolledAd(true);
    iosPool.__setPollResult({ status: 'filled', ad: staleAd });
    iosPool.__emitAvailable(1);

    const onMiss = jest.fn();
    expect(tryShowPreloadedAd(POOL_IOS_INT_NET, { placement: 'prayer_end', bypassInterval: true, onMiss })).toBe(true);
    await flush();

    expect(staleAd.destroy).toHaveBeenCalledTimes(1);
    expect(staleAd.show).not.toHaveBeenCalled();
    expect(isInterstitialVisible()).toBe(false);
    expect(onMiss).toHaveBeenCalledTimes(1);

    // iOS onboarding pool consumes & destroys itself after OPENED
    const obPool = createdPools.get(POOL_IOS_INT_ONBOARDING)!;
    const obAd = makeFakePolledAd(false);
    obPool.__setPollResult({ status: 'filled', ad: obAd });
    obPool.__emitAvailable(1);
    expect(tryShowPreloadedIosOnboarding()).toBe(true);
    await flush();
    obAd.__emit(AdEventType.OPENED);
    expect(obPool.destroy).toHaveBeenCalled();
    // Never leaks even if PAID never fires after CLOSED (15s grace destroy)
    obAd.__emit(AdEventType.CLOSED);
    expect(obAd.__isDestroyed()).toBe(false);
    jest.advanceTimersByTime(15_000);
    expect(obAd.__isDestroyed()).toBe(true);
  });

  test('auto-releases showing failsafe after 60s if native ad never emits CLOSED/ERROR', async () => {
    (Platform as any).OS = 'android';
    const createdPools = new Map<string, ReturnType<typeof makeFakePool>>();
    startAdPreloaders({
      AdPools: {
        create: jest.fn(async (cfg: any) => {
          const p = makeFakePool(cfg);
          createdPools.set(cfg.poolId, p);
          return p;
        }),
        destroyAll: jest.fn(),
      },
      AdPoolPresets: {
        fullscreen: jest.fn((format: string, adUnitId: string, opts: any) => ({ formats: [format], adUnitId, ...opts })),
      },
      AdFormat,
      AdEventType,
      getAdCapabilities: () => ({ backend: 'android-next-gen', fullscreenPreloadFormats: { appOpen: 'supported', interstitial: 'supported' } }),
      isAdsRemoved: () => false,
      isFirstAmenUnlocked: () => true,
    });
    await flush();

    const intPool = createdPools.get(POOL_ANDROID_INT_NET)!;
    const hungAd = makeFakePolledAd(false);
    intPool.__setPollResult({ status: 'filled', ad: hungAd });
    intPool.__emitAvailable(2);

    expect(tryShowPreloadedInterstitial('prayer_end', { bypassInterval: true })).toBe(true);
    await flush();
    expect(isInterstitialVisible()).toBe(true);
    // While hung, second show is blocked
    expect(tryShowPreloadedInterstitial('prayer_end', { bypassInterval: true })).toBe(false);

    // After 60s failsafe, showing lock clears automatically so subsequent ads recover
    jest.advanceTimersByTime(60_000);
    expect(isInterstitialVisible()).toBe(false);
    const nextAd = makeFakePolledAd(false);
    intPool.__setPollResult({ status: 'filled', ad: nextAd });
    intPool.__emitAvailable(1);
    expect(tryShowPreloadedInterstitial('prayer_end', { bypassInterval: true })).toBe(true);
  });

  test('matches real react-native-google-mobile-ads v17.5 capability tokens (supported / experimental)', () => {
    const pkgCaps = fs.readFileSync(
      path.resolve(__dirname, '..', 'node_modules/react-native-google-mobile-ads/lib/commonjs/capabilities/getAdCapabilities.js'),
      'utf8',
    );
    expect(pkgCaps).toContain("const supported = 'supported'");
    expect(pkgCaps).toContain("const experimental = 'experimental'");
    const preloaderSrc = fs.readFileSync(
      path.resolve(__dirname, '..', 'src/services/adPreloader.ts'),
      'utf8',
    );
    expect(preloaderSrc).toContain("status === 'supported' || status === 'experimental'");
    expect(preloaderSrc).not.toContain("=== 'native'");
  });
});

describe('Cold-start speed optimizations & iOS widget Swift hardening', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

  test('metro.config.js enables inlineRequires: true for lazy module evaluation', () => {
    const metro = read('metro.config.js');
    expect(metro).toContain('inlineRequires: true');
  });

  test('RootNavigator and TabNavigator lazy-load non-initial screens via getComponent', () => {
    const rootNav = read('src/navigation/RootNavigator.tsx');
    expect(rootNav).toContain('getComponent={getPrayerFlow}');
    expect(rootNav).toContain('getComponent={getScriptureMemoryScreen}');
    expect(rootNav).not.toMatch(/^import\s+GraceWalkScreen\s+from/m);

    const tabNav = read('src/navigation/TabNavigator.tsx');
    expect(tabNav).toContain('lazy: true');
    expect(tabNav).toContain('getComponent={getBibleScreen}');
    expect(tabNav).toContain('getComponent={getPlanScreen}');
    expect(tabNav).toContain('getComponent={getProfileScreen}');
  });

  test('App.tsx defers 21 post-launch modal/nudge/sync hosts behind postLaunchMounted', () => {
    const app = read('App.tsx');
    expect(app).toContain('postLaunchMounted && <LazyPostLaunchHosts />');
    expect(app).not.toMatch(/^import\s+WeeklyRecapHost\s+from/m);
  });

  test('LoadingOverlay keeps crisp cold-start floor timings', () => {
    const lo = read('src/components/LoadingOverlay.tsx');
    const brandMatch = lo.match(/const BRAND_MIN_MS = (\d+)/);
    const holdMatch = lo.match(/const CONTENT_HOLD_MS = (\d+)/);
    expect(Number(brandMatch?.[1])).toBeLessThanOrEqual(1500);
    expect(Number(holdMatch?.[1])).toBeLessThanOrEqual(3000);
  });

  test('HerBibleVerseWidget.swift uses explicit resolveSegment helper to avoid Swift type-check blowup', () => {
    const swift = read('widgets/ios/HerBibleVerseWidget.swift');
    expect(swift).toContain('private func resolveSegment(');
    expect(swift).not.toContain('daySegs?.evening ?? daySegs?.morning ?? payload?.evening ?? payload?.morning');
  });
});
