import { AppState, Platform } from 'react-native';
import { currentMinAdIntervalMs, type AdPlacement } from '../constants/adPacing';
import {
  __resetInterstitialClockForTest,
  isInterstitialVisible,
  msSinceLastInterstitial,
  noteInterstitialShown,
  revertInterstitialShown,
  setInterstitialVisible,
} from './interstitialVisibility';
import { logEvent } from './firebase';
import { normalizeValue, onAdPaid } from './adRevenue';

// Dedicated Android App Open Ad controller backed by the 4 live AdMob
// APP_OPEN units (`HB_appopen_001`..`004`). Used preferentially for
// `cold_start` and `app_open` (hot-start) opportunities on Android, falling
// back seamlessly to the interstitial engine when no App Open fill is ready.
//
// Hardening invariants (verified against adEngine.ts):
//   • Separate `showingAd` vs `currentAd` + `if (showing) return` in
//     `appOpenOnForeground` and `preloadNext`, so Android's `AppState -> 'active'`
//     firing before `CLOSED` can NEVER orphan a showing ad or freeze LoadingOverlay.
//   • `setInterstitialVisible(true, placement)` + `noteInterstitialShown()` are
//     raised BEFORE `ad.show()`, and `OPENED` re-stamps the exact show moment.
//   • `ad_impression_custom` emits in `PAID` with real normalized `value` +
//     `currency` + `precision` (never $0 on show) so Google Ads tROAS stays exact.
//   • Network errors back off exponentially without burning through all 4 tiers.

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

// Fast step-down delay between HB_appopen_001..004 so all 4 tiers resolve
// comfortably inside LoadingOverlay's 4s LAUNCH_FILL_WAIT_MS window.
export const APP_OPEN_STEP_DOWN_MS = 400;

interface Deps {
  AppOpenAd: any;
  AdEventType: any;
  TestIds?: { APP_OPEN?: string };
  isAdsRemoved: () => boolean;
  /** Optional First-Amen gate: when false, skip preloading App Open ads so
   *  fresh installs don't burn 0%-show-rate requests before Day-1 Amen. */
  isUnlocked?: () => boolean;
}

let deps: Deps | null = null;
let started = false;
let tierIdx = 0;
let netFailures = 0;
let currentAd: any = null;
let currentUnit: AppOpenUnit | null = null;
let showingAd: any = null;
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

function isNetworkErr(e: any): boolean {
  const s = String(e?.code ?? e?.message ?? '').toLowerCase();
  return s.includes('network') || s.includes('timeout') || s.includes('offline');
}

function clearRetry(): void {
  if (retryTimer != null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function preloadNext(): void {
  if (!started || !deps?.AppOpenAd || deps.isAdsRemoved()) return;
  if (deps.isUnlocked && !deps.isUnlocked()) return;
  if (showing || loading || loaded) return;
  clearRetry();
  const unit = selectAppOpenUnit(tierIdx, typeof __DEV__ !== 'undefined' && __DEV__, deps.TestIds?.APP_OPEN);
  try {
    const ad = deps.AppOpenAd.createForAdRequest(unit.id, {});
    currentAd = ad;
    currentUnit = unit;
    loading = true;
    loaded = false;

    const unsubs: (() => void)[] = [];
    const sub = (ev: any, fn: (e?: any) => void) => {
      if (!ev) return;
      const off = ad.addAdEventListener(ev, fn);
      if (typeof off === 'function') unsubs.push(off);
    };
    const cleanup = () => {
      for (const off of unsubs) {
        try { off(); } catch { /* ignore */ }
      }
      unsubs.length = 0;
    };

    sub(deps.AdEventType.LOADED, () => {
      if (currentAd !== ad) return;
      loading = false;
      loaded = true;
      loadedAt = Date.now();
      tierIdx = 0;
      netFailures = 0;
      logEvent('ad_loaded', { path: 'app_open', unit: unit.name });
    });

    sub(deps.AdEventType.OPENED, () => {
      if (showingAd !== ad) return;
      ad.__opened = true;
      try { noteInterstitialShown(); } catch { /* ignore */ }
    });

    sub(deps.AdEventType.CLOSED, () => {
      if (showingAd !== ad && currentAd !== ad) return;
      if (showingAd === ad) {
        showing = false;
        showingAd = null;
        setInterstitialVisible(false);
      }
      if (currentAd === ad) {
        loaded = false;
        currentAd = null;
      }
      cleanup();
      tierIdx = 0;
      preloadNext();
    });

    sub(deps.AdEventType.ERROR, (e: any) => {
      if (showingAd === ad) {
        showing = false;
        showingAd = null;
        setInterstitialVisible(false);
        if (!ad.__opened && typeof ad.__prevShown === 'number') {
          revertInterstitialShown(ad.__prevShown);
        }
        cleanup();
        logEvent('ad_show_failed', { path: 'app_open', unit: unit.name });
        tierIdx = 0;
        preloadNext();
        return;
      }
      if (currentAd !== ad) return;
      loading = false;
      loaded = false;
      currentAd = null;
      cleanup();
      logEvent('ad_load_failed', {
        path: 'app_open',
        unit: unit.name,
        code: String(e?.code ?? e?.message ?? '').slice(0, 60),
      });
      if (isNetworkErr(e)) {
        netFailures += 1;
        const backoffMs = Math.min(10_000 * 2 ** Math.max(0, netFailures - 1), 60_000);
        retryTimer = setTimeout(() => { retryTimer = null; preloadNext(); }, backoffMs);
        return;
      }
      netFailures = 0;
      if (tierIdx + 1 < ANDROID_APP_OPEN_UNITS.length) {
        // Step down cleanly through HB_appopen_001 -> 002 -> 003 -> 004 inside
        // the 4s cold-start fill window.
        tierIdx += 1;
        retryTimer = setTimeout(() => { retryTimer = null; preloadNext(); }, APP_OPEN_STEP_DOWN_MS);
      } else {
        // All 4 tiers missed — back off 45s then retry from top tier.
        tierIdx = 0;
        retryTimer = setTimeout(() => { retryTimer = null; preloadNext(); }, 45_000);
      }
    });

    // PAID stays subscribed for the ad object's full lifetime so post-dismiss
    // revenue callbacks never drop (matches adEngine.ts).
    if (deps.AdEventType?.PAID) {
      let paidSeen = false;
      try {
        ad.addAdEventListener(deps.AdEventType.PAID, (e: any) => {
          if (paidSeen) return;
          paidSeen = true;
          const rawVal = normalizeValue(e?.value);
          const currency = e?.currency || 'USD';
          onAdPaid({
            value: e?.value,
            currency,
            precision: e?.precision,
            format: 'app_open',
            adUnitName: unit.name,
          });
          logEvent('ad_impression_custom', {
            format: 'app_open',
            placement: ad.__placement || 'app_open',
            unit: unit.name,
            value: rawVal,
            currency,
            precision: e?.precision ?? 0,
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
  netFailures = 0;
  preloadNext();
}

export function stopAppOpenAd(): void {
  started = false;
  clearRetry();
  if (showing) {
    showing = false;
    showingAd = null;
    setInterstitialVisible(false);
  }
  currentAd = null;
  currentUnit = null;
  loaded = false;
  loadedAt = 0;
  loading = false;
}

export function appOpenOnForeground(): void {
  if (!started || !deps || deps.isAdsRemoved()) return;
  if (deps.isUnlocked && !deps.isUnlocked()) return;
  // Critical: on Android, MainActivity.onResume fires 'active' BEFORE
  // AdEventType.CLOSED crosses the bridge. Never overwrite currentAd while
  // an App Open Ad is still on screen.
  if (showing) return;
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
  if (showing || isInterstitialVisible()) return false;
  if (msSinceLastInterstitial() < currentMinAdIntervalMs()) return false;

  if (loaded && !isAppOpenFresh(loadedAt)) {
    loaded = false;
    currentAd = null;
  }
  if (!currentAd || !loaded) {
    if (!loading) preloadNext();
    return false;
  }

  const ad = currentAd;
  currentAd = null;
  loaded = false;
  ad.__placement = placement;
  ad.__opened = false;
  showing = true;
  showingAd = ad;
  // Raise visibility BEFORE show() so adAudio pauses playback and bgCausedByAd
  // is armed before GMA launches AdActivity.
  setInterstitialVisible(true, placement);
  const prevShown = noteInterstitialShown();
  ad.__prevShown = prevShown;

  try {
    const res = ad.show();
    if (res && typeof res.catch === 'function') {
      res.catch(() => {
        if (showingAd !== ad) return;
        showing = false;
        showingAd = null;
        setInterstitialVisible(false);
        if (!ad.__opened) revertInterstitialShown(prevShown);
        preloadNext();
      });
    }
    return true;
  } catch {
    if (showingAd === ad) {
      showing = false;
      showingAd = null;
      setInterstitialVisible(false);
      if (!ad.__opened) revertInterstitialShown(prevShown);
    }
    preloadNext();
    return false;
  }
}

export function __resetAppOpenForTest(): void {
  stopAppOpenAd();
  __resetInterstitialClockForTest();
  deps = null;
}
