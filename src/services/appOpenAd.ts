import { AppState, Platform } from 'react-native';
import { MIN_AD_INTERVAL_MS, type AdPlacement } from '../constants/adPacing';
import {
  msSinceLastInterstitial,
  noteInterstitialShown,
  setInterstitialVisible,
} from './interstitialVisibility';
import { logEvent } from './firebase';
import { onAdPaid } from './adRevenue';

// Dedicated Android App Open Ad controller backed by the 4 live AdMob
// APP_OPEN units (`HB_appopen_001`..`004`). Used preferentially for
// `cold_start` and `app_open` (hot-start) opportunities on Android, falling
// back seamlessly to the interstitial engine when no App Open fill is ready.
//
// Benefits:
//   • Policy-sanctioned format for launch & foreground-resume transitions.
//   • Independent AdMob demand pool with 3.5-hour cache freshness (vs 50 min).
//   • Shares the exact global 60s pacing floor (`MIN_AD_INTERVAL_MS`),
//     `setInterstitialVisible()` (audio pause + bgCausedByAd anti-loop), and
//     `onAdPaid()` revenue pipeline.

export interface AppOpenUnit {
  name: string;
  id: string;
}

export const ANDROID_APP_OPEN_UNITS: readonly AppOpenUnit[] = [
  { name: 'HB_appopen_001', id: 'ca-app-pub-4656643588243987/5401165716' },
  { name: 'HB_appopen_002', id: 'ca-app-pub-4656643588243987/4488423772' },
  { name: 'HB_appopen_003', id: 'ca-app-pub-4656643588243987/3561365232' },
  { name: 'HB_appopen_004', id: 'ca-app-pub-4656643588243987/2775002373' },
];

// Google Mobile Ads expires App Open ads after 4 hours; evict at 3.5 hours
// so we never attempt to show a stale fill.
export const APP_OPEN_EXPIRY_MS = 3.5 * 60 * 60 * 1000;

interface Deps {
  AppOpenAd: any;
  AdEventType: any;
  TestIds?: { APP_OPEN?: string };
  isAdsRemoved: () => boolean;
}

let deps: Deps | null = null;
let started = false;
let tierIdx = 0;
let currentAd: any = null;
let currentUnit: AppOpenUnit | null = null;
let loaded = false;
let loadedAt = 0;
let loading = false;
let showing = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Pure helper — returns the next unit to request (TestIds in __DEV__). */
export function selectAppOpenUnit(
  idx: number,
  isDev: boolean,
  testId?: string,
): AppOpenUnit {
  const safe = ANDROID_APP_OPEN_UNITS[Math.min(Math.max(0, idx), ANDROID_APP_OPEN_UNITS.length - 1)];
  if (isDev) {
    return {
      name: `${safe.name}_dev`,
      id: testId ?? 'ca-app-pub-3940256099942544/9257395921',
    };
  }
  return safe;
}

/** Pure helper — checks whether a loaded App Open ad is still fresh. */
export function isAppOpenFresh(atMs: number, nowMs: number = Date.now()): boolean {
  return atMs > 0 && nowMs - atMs < APP_OPEN_EXPIRY_MS;
}

function clearRetry(): void {
  if (retryTimer != null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function preloadNext(): void {
  if (!started || !deps?.AppOpenAd || deps.isAdsRemoved()) return;
  if (loading || loaded) return;
  clearRetry();
  const unit = selectAppOpenUnit(tierIdx, typeof __DEV__ !== 'undefined' && __DEV__, deps.TestIds?.APP_OPEN);
  try {
    const ad = deps.AppOpenAd.createForAdRequest(unit.id, {});
    currentAd = ad;
    currentUnit = unit;
    loading = true;
    loaded = false;

    ad.addAdEventListener(deps.AdEventType.LOADED, () => {
      if (currentAd !== ad) return;
      loading = false;
      loaded = true;
      loadedAt = Date.now();
      tierIdx = 0;
      logEvent('ad_loaded', { path: 'app_open', unit: unit.name });
    });

    ad.addAdEventListener(deps.AdEventType.CLOSED, () => {
      if (currentAd !== ad) return;
      showing = false;
      loaded = false;
      currentAd = null;
      setInterstitialVisible(false);
      tierIdx = 0;
      preloadNext();
    });

    ad.addAdEventListener(deps.AdEventType.ERROR, (e: any) => {
      if (currentAd !== ad) return;
      loading = false;
      loaded = false;
      currentAd = null;
      if (showing) {
        showing = false;
        setInterstitialVisible(false);
        logEvent('ad_show_failed', { path: 'app_open', unit: unit.name });
        tierIdx = 0;
        preloadNext();
        return;
      }
      logEvent('ad_load_failed', {
        path: 'app_open',
        unit: unit.name,
        code: String(e?.code ?? e?.message ?? '').slice(0, 60),
      });
      if (tierIdx + 1 < ANDROID_APP_OPEN_UNITS.length) {
        // Step down immediately through HB_appopen_001 -> 002 -> 003 -> 004.
        tierIdx += 1;
        retryTimer = setTimeout(() => { retryTimer = null; preloadNext(); }, 1500);
      } else {
        // All 4 tiers missed — back off 45s then retry from top tier.
        tierIdx = 0;
        retryTimer = setTimeout(() => { retryTimer = null; preloadNext(); }, 45_000);
      }
    });

    if (deps.AdEventType?.PAID) {
      let paidSeen = false;
      try {
        ad.addAdEventListener(deps.AdEventType.PAID, (e: any) => {
          if (paidSeen) return;
          paidSeen = true;
          onAdPaid({
            value: e?.value,
            currency: e?.currency,
            precision: e?.precision,
            format: 'app_open',
            adUnitName: unit.name,
          });
        });
      } catch { /* older SDK build without PAID */ }
    }

    ad.load();
  } catch {
    loading = false;
  }
}

export function startAppOpenAd(d: Deps): void {
  if (Platform.OS !== 'android') return;
  if (!d.AppOpenAd || !d.AdEventType) return;
  deps = d;
  started = true;
  tierIdx = 0;
  preloadNext();
}

export function stopAppOpenAd(): void {
  started = false;
  clearRetry();
  currentAd = null;
  currentUnit = null;
  loaded = false;
  loadedAt = 0;
  loading = false;
  showing = false;
}

export function appOpenOnForeground(): void {
  if (!started || !deps || deps.isAdsRemoved()) return;
  if (loaded && !isAppOpenFresh(loadedAt)) {
    loaded = false;
    currentAd = null;
  }
  if (!loaded && !loading) preloadNext();
}

/**
 * Attempts to show a cached Android App Open ad for `cold_start` or `app_open`.
 * Returns true if presented; returns false (no-op) so caller can fall back to
 * the interstitial engine without losing fill.
 */
export function maybeShowAppOpenAd(placement: AdPlacement): boolean {
  if (!started || !deps || deps.isAdsRemoved()) return false;
  if (Platform.OS !== 'android') return false;
  if (placement !== 'cold_start' && placement !== 'app_open') return false;
  if (AppState.currentState !== 'active') return false;
  if (msSinceLastInterstitial() < MIN_AD_INTERVAL_MS) return false;

  if (loaded && !isAppOpenFresh(loadedAt)) {
    loaded = false;
    currentAd = null;
  }
  if (!currentAd || !loaded || showing) {
    if (!loading) preloadNext();
    return false;
  }

  try {
    showing = true;
    loaded = false;
    const unitName = currentUnit?.name ?? 'HB_appopen_001';
    const res = currentAd.show();
    if (res && typeof res.catch === 'function') {
      res.catch(() => {
        showing = false;
        currentAd = null;
        setInterstitialVisible(false);
        preloadNext();
      });
    }
    setInterstitialVisible(true, placement);
    noteInterstitialShown();
    logEvent('ad_impression_custom', { format: 'app_open', placement, unit: unitName });
    return true;
  } catch {
    showing = false;
    currentAd = null;
    preloadNext();
    return false;
  }
}

export function __resetAppOpenForTest(): void {
  stopAppOpenAd();
  deps = null;
}
