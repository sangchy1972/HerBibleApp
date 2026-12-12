// Official Google Mobile Ads Preloading API manager.
//
// Wraps react-native-google-mobile-ads v17.5+ `AdPools` + `AdPoolPresets`, which
// bind directly to Google's official native preloaders:
//   • Android GMA Next-Gen SDK 1.7.0: `AppOpenAdPreloader` & `InterstitialAdPreloader`
//   • iOS GMA SDK 13.13.0: `GADAppOpenAdPreloader` & `GADInterstitialAdPreloader`
//
// Design invariants:
//   1. Consent-first: `startAdPreloaders()` is ONLY called from `ads.ts:startAdStack()`
//      AFTER UMP consent, iOS ATT, and `mobileAds().initialize()` have settled.
//   2. Native-only capability gate: verifies `fullscreenPreloadFormats[format]` is
//      `'supported'` (Android Next-Gen) or `'experimental'` (iOS / Android Classic)
//      before creating a pool so unsupported builds / Jest tests degrade to no-op.
//   3. Strict app-wide buffer budget (<= 4 slots total, safely below Google's
//      documented app-wide cap of 6 across Android Next-Gen and iOS).
//   4. Google's official poll-at-show-time contract: ads remain inside Google's native
//      SDK preloader cache until presentation time (`poll()`), giving automatic
//      SDK-managed replenishment and zero JS-held stale ad leaks.
//   5. Revenue safety: attaches `AdEventType.PAID` immediately upon `poll()` and defers
//      `ad.destroy()` until `PAID` lands (or 15s after `CLOSED`) so post-dismiss
//      mediation revenue callbacks are never dropped; preserves Android R5 first-ad
//      value exclusion (`value_omitted: 'first_open_ad'`).

import { AppState, Platform } from 'react-native';
import { currentMinAdIntervalMs, type AdPlacement } from '../constants/adPacing';
import { ANDROID_APP_OPEN_UNITS } from './appOpenAd';
import { classifyRegion, LADDER_NO_FLOOR } from './adLadders';
import { deviceRegion } from './deviceRegion';
import { logEvent } from './firebase';
import {
  isInterstitialVisible,
  msSinceLastInterstitial,
  noteInterstitialShown,
  revertInterstitialShown,
  setInterstitialVisible,
} from './interstitialVisibility';
import { normalizeValue, onAdPaid } from './adRevenue';
import { recordPaidValue } from './adValueStore';

export const POOL_ANDROID_APP_OPEN_TOP = 'hb_appopen_top';
export const POOL_ANDROID_APP_OPEN_NET = 'hb_appopen_net';
export const POOL_ANDROID_INT_NET = 'hb_int_android_net';
export const POOL_IOS_INT_NET = 'hb_int_ios_net';
export const POOL_IOS_INT_ONBOARDING = 'hb_int_ios_onboarding';

const IOS_US_SAFETY_NET = { name: 'HB_ios_splash_00', id: 'ca-app-pub-4656643588243987/9512513187' };
const IOS_WW_SAFETY_NET = { name: 'HB_ios_splash_ww_00', id: 'ca-app-pub-4656643588243987/8692353122' };
const IOS_ONBOARDING_UNIT = { name: 'onboarding_first', id: 'ca-app-pub-4656643588243987/7247618944' };

const INTERSTITIAL_STALENESS_MS = 50 * 60 * 1000;
const APP_OPEN_STALENESS_MS = 3.5 * 60 * 60 * 1000;
const POST_CLOSE_DESTROY_GRACE_MS = 15_000;
const SHOWING_FAILSAFE_MS = 60_000;

export interface PreloaderDeps {
  AdPools: any;
  AdPoolPresets: any;
  AdFormat: any;
  AdEventType: any;
  getAdCapabilities: () => any;
  TestIds?: { INTERSTITIAL?: string; APP_OPEN?: string };
  isAdsRemoved: () => boolean;
  isFirstAmenUnlocked: () => boolean;
  consumeAndroidFirstOpenAdFlag?: () => boolean;
  onFillAvailable?: (poolId: string, format: 'app_open' | 'interstitial') => void;
}

interface ManagedPoolEntry {
  poolId: string;
  format: 'app_open' | 'interstitial';
  unitName: string;
  unitId: string;
  bufferSize: number;
  pool: any;
  observedCount: number;
  unsub: (() => void) | null;
}

let deps: PreloaderDeps | null = null;
let started = false;
let showing = false;
let showingTimer: ReturnType<typeof setTimeout> | null = null;
let epoch = 0;
const pools = new Map<string, ManagedPoolEntry>();
const pendingCreates = new Set<string>();
const destroyTimers = new Set<ReturnType<typeof setTimeout>>();

function clearShowingFailsafe(): void {
  if (showingTimer != null) {
    clearTimeout(showingTimer);
    showingTimer = null;
  }
}

function setShowingLock(active: boolean, myEpoch?: number): void {
  clearShowingFailsafe();
  showing = active;
  if (active) {
    const lockedEpoch = myEpoch ?? epoch;
    showingTimer = setTimeout(() => {
      showingTimer = null;
      if (lockedEpoch !== epoch || !showing) return;
      showing = false;
      setInterstitialVisible(false);
    }, SHOWING_FAILSAFE_MS);
  }
}

function isDevBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__;
}

/** Check whether the linked native GMA SDK exposes an official native preloader for `format`.
 *  RNGMA v17.5+ `getAdCapabilities().fullscreenPreloadFormats` reports:
 *    • `'supported'`    on Android Next-Gen SDK (AppOpenAdPreloader / InterstitialAdPreloader)
 *    • `'experimental'` on iOS GMA SDK & Android Classic (upstream beta label, NOT a veto)
 *    • `'unavailable'`  only when unsupported (e.g. rewarded interstitial on Android)
 */
export function isNativePreloaderSupported(format: 'app_open' | 'interstitial'): boolean {
  if (!deps?.AdPools || !deps?.AdPoolPresets || !deps?.AdFormat || !deps?.getAdCapabilities) return false;
  try {
    const caps = deps.getAdCapabilities();
    const formats = caps?.fullscreenPreloadFormats;
    if (!formats) return false;
    const formatKey = format === 'app_open'
      ? (deps.AdFormat.APP_OPEN ?? 'appOpen')
      : (deps.AdFormat.INTERSTITIAL ?? 'interstitial');
    const status = formats[formatKey] ?? formats[format === 'app_open' ? 'appOpen' : 'interstitial'];
    return status === 'supported' || status === 'experimental';
  } catch {
    return false;
  }
}

/** Total configured buffer depth across all active pools (strictly <= 4, below Google's cap of 6). */
export function activePreloaderBufferBudget(): number {
  let sum = 0;
  for (const p of pools.values()) sum += p.bufferSize;
  return sum;
}

export function hasPreloadedAd(poolId: string): boolean {
  if (!started || !deps || deps.isAdsRemoved() || showing) return false;
  const entry = pools.get(poolId);
  return !!entry && entry.observedCount > 0;
}

export function hasAnyPreloadedAppOpen(): boolean {
  return hasPreloadedAd(POOL_ANDROID_APP_OPEN_TOP) || hasPreloadedAd(POOL_ANDROID_APP_OPEN_NET);
}

export function hasPreloadedInterstitial(): boolean {
  const id = Platform.OS === 'android' ? POOL_ANDROID_INT_NET : POOL_IOS_INT_NET;
  return hasPreloadedAd(id);
}

async function createPool(spec: {
  poolId: string;
  format: 'app_open' | 'interstitial';
  unitName: string;
  unitId: string;
  bufferSize: number;
  stalenessWindowMillis: number;
}): Promise<void> {
  if (!started || !deps || deps.isAdsRemoved()) return;
  if (pools.has(spec.poolId) || pendingCreates.has(spec.poolId)) return;
  if (!isNativePreloaderSupported(spec.format)) return;

  const myEpoch = epoch;
  pendingCreates.add(spec.poolId);
  try {
    const adFormat = spec.format === 'app_open' ? deps.AdFormat.APP_OPEN : deps.AdFormat.INTERSTITIAL;
    const config = deps.AdPoolPresets.fullscreen(adFormat, spec.unitId, {
      poolId: spec.poolId,
      bufferSize: spec.bufferSize,
      stalenessWindowMillis: spec.stalenessWindowMillis,
    });
    const pool = await deps.AdPools.create(config);
    if (myEpoch !== epoch || !started || !deps || deps.isAdsRemoved()) {
      try { pool?.destroy?.(); } catch { /* ignore */ }
      return;
    }

    const entry: ManagedPoolEntry = {
      poolId: spec.poolId,
      format: spec.format,
      unitName: spec.unitName,
      unitId: spec.unitId,
      bufferSize: pool?.resolved?.effectiveBufferSize ?? spec.bufferSize,
      pool,
      observedCount: 0,
      unsub: null,
    };

    const syncAvailability = () => {
      if (myEpoch !== epoch || !pools.has(spec.poolId)) return;
      try {
        const p = pool.getAvailability?.();
        if (p && typeof p.then === 'function') {
          p.then((avail: { available?: boolean; observedCount?: number }) => {
            if (myEpoch !== epoch || pools.get(spec.poolId) !== entry) return;
            const prev = entry.observedCount;
            entry.observedCount = Math.max(0, Number(avail?.observedCount ?? (avail?.available ? 1 : 0)));
            if (entry.observedCount > 0 && prev === 0) {
              deps?.onFillAvailable?.(spec.poolId, spec.format);
            }
          }).catch(() => {});
        }
      } catch { /* ignore */ }
    };

    if (typeof pool.addListener === 'function') {
      entry.unsub = pool.addListener((ev: any) => {
        if (myEpoch !== epoch || pools.get(spec.poolId) !== entry) return;
        if (ev?.type === 'available') {
          entry.observedCount = Math.max(1, entry.observedCount + 1);
          logEvent('ad_preloader_available', { pool_id: spec.poolId, format: spec.format, unit: spec.unitName });
          deps?.onFillAvailable?.(spec.poolId, spec.format);
          syncAvailability();
        } else if (ev?.type === 'exhausted') {
          entry.observedCount = 0;
          logEvent('ad_preloader_exhausted', { pool_id: spec.poolId, format: spec.format, unit: spec.unitName });
        } else if (ev?.type === 'error') {
          logEvent('ad_preloader_error', {
            pool_id: spec.poolId,
            format: spec.format,
            unit: spec.unitName,
            code: String(ev?.error?.code ?? ev?.error?.message ?? '').slice(0, 60),
          });
        }
      });
    }

    pools.set(spec.poolId, entry);
    logEvent('ad_preloader_started', {
      pool_id: spec.poolId,
      format: spec.format,
      unit: spec.unitName,
      requested_buffer: spec.bufferSize,
      effective_buffer: entry.bufferSize,
      degraded: pool?.resolved?.degraded ? 1 : 0,
    });
    syncAvailability();
  } catch (e: any) {
    logEvent('ad_preloader_create_failed', {
      pool_id: spec.poolId,
      format: spec.format,
      code: String(e?.code ?? e?.message ?? '').slice(0, 60),
    });
  } finally {
    pendingCreates.delete(spec.poolId);
  }
}

function startAndroidAppOpenPools(): void {
  if (!started || !deps || Platform.OS !== 'android') return;
  if (deps.isAdsRemoved() || !deps.isFirstAmenUnlocked()) return;
  const dev = isDevBuild();
  const topUnit = ANDROID_APP_OPEN_UNITS[0];
  void createPool({
    poolId: POOL_ANDROID_APP_OPEN_TOP,
    format: 'app_open',
    unitName: dev ? `${topUnit.name}_dev` : topUnit.name,
    unitId: dev ? (deps.TestIds?.APP_OPEN ?? 'ca-app-pub-3940256099942544/9257395921') : topUnit.id,
    bufferSize: 1,
    stalenessWindowMillis: APP_OPEN_STALENESS_MS,
  });
  if (!dev) {
    const netUnit = ANDROID_APP_OPEN_UNITS[ANDROID_APP_OPEN_UNITS.length - 1];
    void createPool({
      poolId: POOL_ANDROID_APP_OPEN_NET,
      format: 'app_open',
      unitName: netUnit.name,
      unitId: netUnit.id,
      bufferSize: 1,
      stalenessWindowMillis: APP_OPEN_STALENESS_MS,
    });
  }
}

/**
 * Stand up Google Mobile Ads' official native Preloader pools for this platform.
 * MUST ONLY be invoked after UMP consent, iOS ATT, and `mobileAds().initialize()`.
 */
export function startAdPreloaders(injected: PreloaderDeps): void {
  deps = injected;
  if (deps.isAdsRemoved()) return;
  started = true;

  if (Platform.OS === 'android') {
    const iso = deviceRegion();
    const region = classifyRegion(iso === 'US', iso);
    const netUnit = LADDER_NO_FLOOR[region];
    // Android keeps live units even in dev builds (owner spec 2026-08-05).
    void createPool({
      poolId: POOL_ANDROID_INT_NET,
      format: 'interstitial',
      unitName: netUnit.name,
      unitId: netUnit.id,
      bufferSize: 2,
      stalenessWindowMillis: INTERSTITIAL_STALENESS_MS,
    });
    startAndroidAppOpenPools();
    return;
  }

  // iOS
  const dev = isDevBuild();
  const isUs = deviceRegion() === 'US';
  const netSpec = isUs ? IOS_US_SAFETY_NET : IOS_WW_SAFETY_NET;
  void createPool({
    poolId: POOL_IOS_INT_NET,
    format: 'interstitial',
    unitName: dev ? 'ios_test_interstitial' : netSpec.name,
    unitId: dev ? (deps.TestIds?.INTERSTITIAL ?? 'ca-app-pub-3940256099942544/1033173712') : netSpec.id,
    bufferSize: 2,
    stalenessWindowMillis: INTERSTITIAL_STALENESS_MS,
  });

  if (!deps.isFirstAmenUnlocked()) {
    void createPool({
      poolId: POOL_IOS_INT_ONBOARDING,
      format: 'interstitial',
      unitName: IOS_ONBOARDING_UNIT.name,
      unitId: dev ? (deps.TestIds?.INTERSTITIAL ?? 'ca-app-pub-3940256099942544/1033173712') : IOS_ONBOARDING_UNIT.id,
      bufferSize: 1,
      stalenessWindowMillis: INTERSTITIAL_STALENESS_MS,
    });
  }
}

/** Called when Day-1 First Amen completes: starts Android App Open pools.
 *  iOS onboarding pool is retired by `tryShowPreloadedIosOnboarding()` once
 *  consumed (or after a short grace window) so the immediate post-Amen call to
 *  `maybeShowOnboardingInterstitial()` can still poll its preloaded fill. */
export function notifyPreloadersFirstAmenUnlocked(): void {
  if (!started || !deps || deps.isAdsRemoved()) return;
  if (Platform.OS === 'android') {
    startAndroidAppOpenPools();
  } else {
    const timer = setTimeout(() => {
      destroyTimers.delete(timer);
      destroyPool(POOL_IOS_INT_ONBOARDING);
    }, 10_000);
    destroyTimers.add(timer);
  }
}

export function destroyPool(poolId: string): void {
  const entry = pools.get(poolId);
  if (!entry) return;
  pools.delete(poolId);
  try { entry.unsub?.(); } catch { /* ignore */ }
  try { entry.pool?.destroy?.(); } catch { /* ignore */ }
}

/** Refresh cached availability counts from native SDK pools (called on foreground resume). */
export function refreshPreloaderAvailability(): void {
  if (!started || !deps || deps.isAdsRemoved()) return;
  const myEpoch = epoch;
  for (const entry of pools.values()) {
    try {
      const p = entry.pool?.getAvailability?.();
      if (p && typeof p.then === 'function') {
        p.then((avail: { available?: boolean; observedCount?: number }) => {
          if (myEpoch !== epoch || pools.get(entry.poolId) !== entry) return;
          entry.observedCount = Math.max(0, Number(avail?.observedCount ?? (avail?.available ? 1 : 0)));
        }).catch(() => {});
      }
    } catch { /* ignore */ }
  }
}

/** Tear down all native SDK preload pools (on Remove-Ads IAP or test reset). */
export function stopAllAdPreloaders(): void {
  epoch += 1;
  started = false;
  clearShowingFailsafe();
  if (showing) {
    showing = false;
    setInterstitialVisible(false);
  }
  pendingCreates.clear();
  for (const timer of destroyTimers) {
    clearTimeout(timer);
  }
  destroyTimers.clear();
  for (const entry of pools.values()) {
    try { entry.unsub?.(); } catch { /* ignore */ }
    try { entry.pool?.destroy?.(); } catch { /* ignore */ }
  }
  pools.clear();
  try { deps?.AdPools?.destroyAll?.(); } catch { /* ignore */ }
}

function scheduleDeferredDestroy(ad: any): ReturnType<typeof setTimeout> {
  const timer = setTimeout(() => {
    destroyTimers.delete(timer);
    try { ad?.destroy?.(); } catch { /* ignore */ }
  }, POST_CLOSE_DESTROY_GRACE_MS);
  destroyTimers.add(timer);
  return timer;
}

export interface ShowPreloadedOptions {
  placement: AdPlacement | 'onboarding_first';
  bypassInterval?: boolean;
  onMiss?: () => void;
  onShown?: () => void;
}

/**
 * Synchronously claims a ready native preloaded ad from `poolId` and polls+shows
 * it from Google's SDK preloader buffer. Returns `true` immediately when claimed,
 * or `false` if no preloaded ad is currently buffered so the caller can fall back.
 */
export function tryShowPreloadedAd(poolId: string, opts: ShowPreloadedOptions): boolean {
  if (!started || !deps || deps.isAdsRemoved()) return false;
  if (AppState?.currentState && AppState.currentState !== 'active') return false;
  if (showing || isInterstitialVisible()) return false;
  if (!opts.bypassInterval && msSinceLastInterstitial() < currentMinAdIntervalMs()) return false;

  const entry = pools.get(poolId);
  if (!entry || entry.observedCount <= 0) return false;

  const myEpoch = epoch;
  const activeDeps = deps;
  setShowingLock(true, myEpoch);
  entry.observedCount = Math.max(0, entry.observedCount - 1);
  setInterstitialVisible(true, opts.placement);
  const prevShown = noteInterstitialShown();

  const releaseOnMiss = () => {
    setShowingLock(false);
    setInterstitialVisible(false);
    revertInterstitialShown(prevShown);
    opts.onMiss?.();
  };

  void Promise.resolve()
    .then(() => entry.pool.poll())
    .then((result: any) => {
      if (myEpoch !== epoch || !started || activeDeps.isAdsRemoved()) {
        try { if (result?.status === 'filled') result.ad?.destroy?.(); } catch { /* ignore */ }
        releaseOnMiss();
        return;
      }

      if (result?.status !== 'filled' || !result.ad) {
        entry.observedCount = 0;
        releaseOnMiss();
        return;
      }

      const ad = result.ad;
      if (typeof ad.isStaleByPolicy === 'function' && ad.isStaleByPolicy()) {
        try { ad.destroy?.(); } catch { /* ignore */ }
        logEvent('ad_preloader_stale_evicted', { pool_id: poolId, format: entry.format, unit: entry.unitName });
        refreshPreloaderAvailability();
        releaseOnMiss();
        return;
      }

      const excludeFirstAdValue =
        Platform.OS === 'android' && entry.format === 'interstitial'
          ? Boolean(activeDeps.consumeAndroidFirstOpenAdFlag?.())
          : false;

      let opened = false;
      let closed = false;
      let paidSeen = false;
      let destroyTimer: ReturnType<typeof setTimeout> | null = null;
      const unsubs: Array<() => void> = [];
      const clearLifecycleSubs = () => {
        for (const off of unsubs) {
          try { off(); } catch { /* ignore */ }
        }
        unsubs.length = 0;
      };
      const destroyNow = () => {
        if (destroyTimer != null) {
          clearTimeout(destroyTimer);
          destroyTimers.delete(destroyTimer);
          destroyTimer = null;
        }
        try { ad.destroy?.(); } catch { /* ignore */ }
      };

      // Attach PAID first and keep alive past CLOSED so post-dismiss mediation revenue lands.
      if (activeDeps.AdEventType?.PAID) {
        try {
          ad.addAdEventListener(activeDeps.AdEventType.PAID, (e: any) => {
            try {
              if (paidSeen) return;
              paidSeen = true;
              const rawVal = normalizeValue(e?.value);
              const currency = e?.currency || 'USD';
              if (Platform.OS === 'android' && entry.format === 'interstitial' && rawVal > 0) {
                recordPaidValue(rawVal);
              }
              onAdPaid({
                value: e?.value,
                currency,
                precision: e?.precision,
                format: entry.format,
                adUnitName: entry.unitName,
              });
              if (excludeFirstAdValue) {
                logEvent('ad_impression_custom', {
                  format: entry.format,
                  placement: opts.placement,
                  unit: entry.unitName,
                  path: 'preloader',
                  value_omitted: 'first_open_ad',
                });
              } else {
                logEvent('ad_impression_custom', {
                  format: entry.format,
                  placement: opts.placement,
                  unit: entry.unitName,
                  path: 'preloader',
                  value: rawVal,
                  currency,
                  precision: e?.precision ?? 0,
                });
              }
              if (closed) destroyNow();
            } catch { /* never throw inside native ad callback */ }
          });
        } catch { /* older SDK build without PAID */ }
      }

      const sub = (evType: any, fn: (e?: any) => void) => {
        if (!evType) return;
        try {
          const off = ad.addAdEventListener(evType, fn);
          if (typeof off === 'function') unsubs.push(off);
        } catch { /* ignore */ }
      };

      sub(activeDeps.AdEventType?.OPENED, () => {
        opened = true;
        try { noteInterstitialShown(); } catch { /* ignore */ }
        opts.onShown?.();
        logEvent('ad_preloader_show', {
          pool_id: poolId,
          format: entry.format,
          placement: opts.placement,
          unit: entry.unitName,
        });
      });

      sub(activeDeps.AdEventType?.CLOSED, () => {
        if (closed) return;
        closed = true;
        setShowingLock(false);
        setInterstitialVisible(false);
        clearLifecycleSubs();
        if (paidSeen) {
          destroyNow();
        } else {
          destroyTimer = scheduleDeferredDestroy(ad);
        }
        refreshPreloaderAvailability();
      });

      sub(activeDeps.AdEventType?.ERROR, () => {
        if (closed) return;
        closed = true;
        setShowingLock(false);
        setInterstitialVisible(false);
        if (!opened) revertInterstitialShown(prevShown);
        clearLifecycleSubs();
        destroyNow();
        logEvent('ad_show_failed', { path: 'preloader', pool_id: poolId, placement: opts.placement, unit: entry.unitName });
        refreshPreloaderAvailability();
      });

      try {
        const res = ad.show();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            if (closed) return;
            closed = true;
            setShowingLock(false);
            setInterstitialVisible(false);
            if (!opened) revertInterstitialShown(prevShown);
            clearLifecycleSubs();
            destroyNow();
            logEvent('ad_show_failed', { path: 'preloader', pool_id: poolId, placement: opts.placement, unit: entry.unitName });
            refreshPreloaderAvailability();
          });
        }
      } catch {
        closed = true;
        setShowingLock(false);
        setInterstitialVisible(false);
        if (!opened) revertInterstitialShown(prevShown);
        clearLifecycleSubs();
        destroyNow();
        refreshPreloaderAvailability();
      }
    })
    .catch(() => {
      releaseOnMiss();
    });

  return true;
}

/** Try Android's official App Open preloader pools (top tier first, then safety net). */
export function tryShowPreloadedAppOpen(placement: AdPlacement, onMiss?: () => void): boolean {
  if (Platform.OS !== 'android') return false;
  if (placement !== 'cold_start' && placement !== 'app_open') return false;
  if (hasPreloadedAd(POOL_ANDROID_APP_OPEN_TOP)) {
    return tryShowPreloadedAd(POOL_ANDROID_APP_OPEN_TOP, {
      placement,
      onMiss: () => {
        if (!tryShowPreloadedAd(POOL_ANDROID_APP_OPEN_NET, { placement, onMiss })) {
          onMiss?.();
        }
      },
    });
  }
  if (hasPreloadedAd(POOL_ANDROID_APP_OPEN_NET)) {
    return tryShowPreloadedAd(POOL_ANDROID_APP_OPEN_NET, { placement, onMiss });
  }
  return false;
}

/** Try the platform's official Interstitial safety-net preloader pool. */
export function tryShowPreloadedInterstitial(
  placement: AdPlacement | 'onboarding_first',
  opts?: { bypassInterval?: boolean; onMiss?: () => void; onShown?: () => void },
): boolean {
  const poolId = Platform.OS === 'android' ? POOL_ANDROID_INT_NET : POOL_IOS_INT_NET;
  return tryShowPreloadedAd(poolId, {
    placement,
    bypassInterval: opts?.bypassInterval,
    onMiss: opts?.onMiss,
    onShown: opts?.onShown,
  });
}

/** Try iOS's dedicated first-open onboarding preloader pool. */
export function tryShowPreloadedIosOnboarding(opts?: { onMiss?: () => void; onShown?: () => void }): boolean {
  if (Platform.OS !== 'ios') return false;
  return tryShowPreloadedAd(POOL_IOS_INT_ONBOARDING, {
    placement: 'onboarding_first',
    bypassInterval: true,
    onMiss: opts?.onMiss,
    onShown: () => {
      opts?.onShown?.();
      destroyPool(POOL_IOS_INT_ONBOARDING);
    },
  });
}

export function __resetAdPreloaderForTest(): void {
  stopAllAdPreloaders();
  deps = null;
}
