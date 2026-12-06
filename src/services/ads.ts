// AdMob interstitial ads via react-native-google-mobile-ads.
//
// App ID (app.json) + the interstitial UNIT below are the REAL ones. The dev
// build still uses the TEST interstitial (via the __DEV__ guard) so we never
// serve / click our own LIVE ad in debug (which flags the account). More
// waterfall units can be added later. UMP consent is wired in initAds()
// (requestInfoUpdate + show form if required).
//
// The native module is loaded with a guarded require (not a static import) so a
// dev client built BEFORE the module was added doesn't crash at import time —
// the same defensive pattern used in services/firebase.ts. On such a build all
// functions below become silent no-ops.
//
// ─── ⏳ LEGACY GMA SDK HAS A DEATH DATE — READ THIS BEFORE Q2 2027 ───────────
// On 2026-07-06 Google announced GMA Next-Gen SDK (Android) and declared the
// SDK this file uses to be LEGACY:
//   https://ads-developers.googleblog.com/2026/07/announcing-google-mobile-ads-next-gen.html
//   "Google Mobile Ads SDK for Android is now legacy."
// Timetable (https://developers.google.com/admob/android/deprecation):
//   2027-06-30  Deprecated — ads still serve, technical support ENDS.
//   2028-06-30  Sunset     — ads at RISK OF NOT SERVING, and Play blocks
//                            releases for shipping an "outdated SDK".
// We are deliberately NOT migrating yet (decision 2026-07-12). Why:
//   • Next-Gen is ANDROID-ONLY. No iOS version exists and Google has not
//     announced one — the word "iOS" doesn't appear in the announcement.
//   • NO React Native / Expo / Flutter / Unity wrapper exists for it, from
//     anyone. Migrating means hand-writing a Kotlin Expo module (init on a
//     background thread, ~30 interstitial units, a callback bridge that
//     marshals Next-Gen's background-thread callbacks back to the main thread)
//     and owning it forever.
//   • Next-Gen and legacy CANNOT coexist in one Android binary — they share the
//     com.google.android.gms.ads namespace, so we'd also have to patch
//     react-native-google-mobile-ads to strip its Android half while keeping it
//     for iOS. Two ad stacks, two consent wirings, one waterfall behaving two ways.
//   • The headline Next-Gen win (banner latency) doesn't apply — we run
//     interstitials only.
// The RIGHT outcome is the RN library gaining Next-Gen support once, for
// everyone. Track: https://github.com/invertase/react-native-google-mobile-ads/issues/836
// (opened Feb 2026, still UNANSWERED as of 2026-07-12).
// ⇒ REVISIT BY Q2 2027. If issue #836 is still dead by then and Google still
//   hasn't shipped Next-Gen for iOS, we have to plan the bespoke Android module
//   with real lead time — not discover the problem when Play blocks a release.
// Mediation is NOT a blocker either way: Next-Gen reuses the SAME
// com.google.ads.mediation:* adapters (see plugins/withAdMobMediation.js), ad
// unit IDs are unchanged, and the UMP API is identical — so the port, when it
// happens, is about the SDK surface, not the ad business config.

import { Platform, AppState, InteractionManager } from 'react-native';
import { sheetOpen, onPromptSurfaceChange } from '../state/promptSurface';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent, setUserProps } from './firebase';
import { ensureAttRequested } from './att';
import { startUsController, stopUsController, usOnShowOpportunity, isUsControllerActive, usCancelPendingShow } from './usInterstitial';
import { startAdEngine, stopAdEngine, isAdEngineActive, engineOnShowOpportunity, engineOnForeground, engineCancelPendingShow } from './adEngine';
import { startAppOpenAd, stopAppOpenAd, appOpenOnForeground, maybeShowAppOpenAd } from './appOpenAd';
import { hydrateAdValueStore } from './adValueStore';
import { setInterstitialVisible, noteInterstitialShown } from './interstitialVisibility';
import { firstOpenGateActive, gateSignalFill, gateSignalError } from './firstOpenAdGate';
import { deviceRegion } from './deviceRegion';
import { initAdRevenue, onAdPaid } from './adRevenue';
import { hydrateAdRevenueConfig, refreshAdRevenueConfig, isFirstRun } from './adRevenueConfig';
import { MIN_AD_INTERVAL_MS, type AdPlacement } from '../constants/adPacing';
import { installAdWatchdog, checkAdDeathOnLaunch } from './adWatchdog';

let mobileAdsFn: any = null;
let InterstitialAdCls: any = null;
let AppOpenAdCls: any = null;
let AdEventTypeEnum: any = null;
let TestIdsObj: any = null;
let AdsConsentObj: any = null;   // UMP (User Messaging Platform) consent API
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const ads = require('react-native-google-mobile-ads');
  mobileAdsFn = ads.default;
  InterstitialAdCls = ads.InterstitialAd;
  AppOpenAdCls = ads.AppOpenAd;
  AdEventTypeEnum = ads.AdEventType;
  TestIdsObj = ads.TestIds;
  AdsConsentObj = ads.AdsConsent;
} catch {
  /* native module not in this build → no-op everywhere below */
}

// ATT lives in its own module now (services/att) so it can be fired at app root
// BEFORE ads, independently of the consent flow — see the note there and the
// 5.1.2(i) rejection. We only AWAIT it here so the SDK inits with the resolved
// status; we no longer own the prompt.

// Real interstitial ad units for the simple single-unit path (everyone who is
// NOT routed to the US waterfall controller: non-US Android, all iOS, and any
// device whose region can't be detected). Android uses a DEDICATED unit so its
// global traffic no longer pollutes the US ladder's unit-0 (3482477831) stats
// in the AdMob console. Per-platform — AdMob unit IDs are NOT interchangeable
// across iOS/Android, and each lives under its own platform App ID (see
// app.json react-native-google-mobile-ads androidAppId / iosAppId).
const REAL_INTERSTITIAL_UNIT_ID = Platform.select({
  // Dedicated non-US units per platform (HB_ios_splash_ww_00 / a dedicated
  // Android ww unit) so worldwide traffic never pollutes the US ladder's unit-0
  // stats in the AdMob console.
  ios:     'ca-app-pub-4656643588243987/8692353122',
  android: 'ca-app-pub-4656643588243987/5238876625',
  default: 'ca-app-pub-4656643588243987/5238876625',
}) as string;
// In a DEV build ALWAYS use Google's TEST interstitial so we never serve / click
// our own LIVE ad (that gets the AdMob account flagged). The production build
// uses the real unit. To verify the real unit on a device safely, register it as
// a test device in AdMob instead of removing this guard.
// Dedicated iOS Worldwide (non-US) waterfall tiers — all 5 units exist live in
// AdMob (HB_ios_splash_ww_04 → 00). Non-US iOS production builds try the higher
// tiers first and step down cleanly to ww_00 on load failure so non-US eCPM is
// no longer capped at a single no-floor unit.
const IOS_WW_UNITS: readonly { name: string; id: string }[] = [
  { name: 'HB_ios_splash_ww_04', id: 'ca-app-pub-4656643588243987/3302532281' },
  { name: 'HB_ios_splash_ww_03', id: 'ca-app-pub-4656643588243987/1719337978' },
  { name: 'HB_ios_splash_ww_02', id: 'ca-app-pub-4656643588243987/3032419649' },
  { name: 'HB_ios_splash_ww_01', id: 'ca-app-pub-4656643588243987/6644361592' },
  { name: 'HB_ios_splash_ww_00', id: 'ca-app-pub-4656643588243987/8692353122' },
];
let iosWwTierIdx = 0;

function currentSimpleUnit(): { name: string; id: string } {
  if (Platform.OS === 'ios' && !__DEV__) {
    return IOS_WW_UNITS[Math.min(iosWwTierIdx, IOS_WW_UNITS.length - 1)];
  }
  return { name: 'ww_interstitial', id: INTERSTITIAL_UNIT_ID };
}

const INTERSTITIAL_UNIT_ID: string = __DEV__
  ? (TestIdsObj?.INTERSTITIAL ?? 'ca-app-pub-3940256099942544/1033173712')
  : REAL_INTERSTITIAL_UNIT_ID;

// Dedicated FIRST-OPEN onboarding interstitials (text/image/rich-media only —
// the units have no video formats configured). Loaded in PARALLEL with the
// regular preload/US-controller as a third independent request, and shown
// with PRIORITY during onboarding: the flow attempts it right after the
// welcome screen and again on every step transition until it has shown once
// (per user: it MUST show once before onboarding completes, then never
// again). Per-platform units under their own App IDs; same __DEV__ test-unit
// policy as above.
const REAL_ONBOARDING_UNIT_ID = Platform.select({
  android: 'ca-app-pub-4656643588243987/5004598985',
  ios:     'ca-app-pub-4656643588243987/7247618944',
  default: 'ca-app-pub-4656643588243987/5004598985',
}) as string;
const ONBOARDING_INTERSTITIAL_UNIT_ID: string = __DEV__
  ? (TestIdsObj?.INTERSTITIAL ?? 'ca-app-pub-3940256099942544/1033173712')
  : REAL_ONBOARDING_UNIT_ID;

// ─── Startup must never hang on the ad stack ────────────────────────────────
// mobileAds().initialize() initializes EVERY mediation adapter on the classpath
// (Liftoff today; Pangle / InMobi / Meta when they're switched on). An adapter
// that is compiled in but NOT yet configured in the AdMob console — or one that
// is just slow on a bad network — can leave that promise pending forever. It
// can't crash us (the whole of initAds is inside a try/catch and it's called
// fire-and-forget off runAfterInteractions, so the UI never waits on it), but an
// unbounded await here would silently kill the ENTIRE ad pipeline for the
// session: `initialized` would never flip, so preloadOnboarding / preload /
// startUsController would never run. Invisible zero-revenue.
//
// So every await in the init path is bounded, and on timeout we go ahead anyway:
// ad requests made before the SDK finishes initializing are queued by the native
// SDK, and if one really does fail, the ERROR handler already reloads.
const INIT_TIMEOUT_MS = 8000;      // SDK + adapter initialization
// UMP info update — a network call, no human. 15s, not 6: on a slow EEA
// network a 6s cut-off skipped the form THIS launch and let it surface on
// the NEXT one, after ATT had already been answered — the exact optics
// Apple rejected under 5.1.1(iv). Android calls this fire-and-forget, so the
// longer bound blocks nothing there.
const CONSENT_TIMEOUT_MS = 15000;
// The UMP FORM wait is a human reading a full-screen consent sheet, not a
// network op — and on iOS the ATT prompt is sequenced BEHIND it (Guideline
// 5.1.1(iv), 2026-08-26): if this bound fired at network scale, ATT would pop
// OVER the form the moment a slow reader passed the timeout, recreating the
// exact "asked to track after declining" overlap Apple rejected. 90s = read
// time with a wide margin; the timeout only exists so a UMP hang can't strand
// ATT + ad init forever (which would re-break 5.1.2(i)).
const UMP_FORM_TIMEOUT_MS = 90000;
const ATT_TIMEOUT_MS = 30000;      // waits on a human tapping the iOS prompt

/** Resolves to `fallback` if `p` hasn't settled within `ms`. Never rejects. */
function bounded<T>(p: Promise<T>, ms: number, fallback: T, label: string): Promise<T> {
  return new Promise<T>((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      logEvent('ads_init_timeout', { step: label });
      resolve(fallback);
    }, ms);
    p.then(
      (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } },
      () => { if (!done) { done = true; clearTimeout(timer); resolve(fallback); } },
    );
  });
}

// UMP (GDPR) consent gathering as a shared ONE-SHOT, so App.tsx can sequence it
// at app root and initAds can await the same promise without a second
// requestInfoUpdate. Ordering is the whole point (App Review 5.1.1(iv),
// 2026-08-26, reviewed 1.4.2(28)): the GDPR form must appear BEFORE the ATT
// prompt — Apple: "If the app shows the GDPR prompt before showing the App
// Tracking Transparency permission request, there is no need to modify the
// wording." The reverse order (what 1.4.2 shipped after ATT was hoisted to app
// root for 5.1.2(i)) reads as "asking permission to track after the user chose
// Ask App Not to Track". Never rejects; outside consent regions the form call
// resolves without showing anything.
let umpGathered: Promise<void> | null = null;
export function ensureUmpConsentGathered(): Promise<void> {
  if (!AdsConsentObj) return Promise.resolve();
  if (!umpGathered) {
    umpGathered = (async () => {
      try {
        const info = await bounded(AdsConsentObj.requestInfoUpdate(), CONSENT_TIMEOUT_MS, null, 'ump_info');
        // A timed-out / failed info update is NOT "no consent needed": the
        // form stays owed and is retried on the next foreground
        // (retryUmpConsentIfNeeded) — the owner in the EEA saw the GDPR
        // sheet "skipped by code" on a slow first launch (2026-09-17).
        umpInfoFailed = info == null;
        const form = AdsConsentObj.loadAndShowConsentFormIfRequired();
        // A form answered AFTER the bound (a slow reader on a long form) must
        // still release an iOS ad stack that initAds meanwhile held — without
        // waiting for a foreground (audit 2026-09-18). Before the bound the
        // hold does not exist yet, so this is a no-op on the normal path.
        form.then(async () => { if (adsHeldForConsent) { await refreshConsentInfo(); await releaseConsentHold(); } }).catch(() => {});
        await bounded(form, UMP_FORM_TIMEOUT_MS, null, 'ump_form');
      } catch { umpInfoFailed = true; }
      await refreshConsentInfo();
    })();
  }
  return umpGathered;
}

// ── Consent state (UMP) ──────────────────────────────────────────────────────
// What the SDK knows after the last info update — read, never guessed. On
// iOS the whole ad stack is HELD until `canRequestAds` (Google's UMP
// contract: no ad request before consent is resolved; outside consent regions
// the first successful info update says NOT_REQUIRED and ads flow at once).
// Android keeps the owner's parallel-UMP trade-off (ad-request spec v1.0).
interface ConsentInfo { status: string; canRequestAds: boolean; privacyOptionsRequirementStatus: string }
let consentInfo: ConsentInfo | null = null;
let umpInfoFailed = false;                       // retried on the next foreground
let umpRetryInFlight: Promise<void> | null = null;
let adsHeldForConsent = false;                   // iOS: initAds stopped before initialize()

async function refreshConsentInfo(): Promise<void> {
  if (!AdsConsentObj) return;
  try {
    const i = await AdsConsentObj.getConsentInfo();
    consentInfo = {
      status: String(i?.status ?? 'UNKNOWN'),
      canRequestAds: i?.canRequestAds === true,
      privacyOptionsRequirementStatus: String(i?.privacyOptionsRequirementStatus ?? 'UNKNOWN'),
    };
    logEvent('ump_consent', {
      status: consentInfo.status,
      can_request: consentInfo.canRequestAds ? '1' : '0',
      privacy_options: consentInfo.privacyOptionsRequirementStatus,
      info_failed: umpInfoFailed ? '1' : '0',
    });
  } catch { umpInfoFailed = true; /* the retry re-reads it */ }
}

function consentAllowsAds(): boolean {
  if (Platform.OS !== 'ios' || !AdsConsentObj) return true;
  return consentInfo?.canRequestAds === true;
}

/** Every foreground (adsOnForeground): a consent info update that failed at
 *  launch is retried; the form shows if it is owed; a held iOS ad stack
 *  starts once requests are allowed. */
/** iOS: the ad stack initAds held starts the moment requests are allowed. */
async function releaseConsentHold(): Promise<void> {
  if (!adsHeldForConsent || !consentAllowsAds()) return;
  adsHeldForConsent = false;
  await startAdStack();
}

export function retryUmpConsentIfNeeded(): void {
  // Runs for a failed info update AND for a held stack: a held stack whose
  // info update had succeeded (the form outlived its bound) was never
  // released before — zero iOS ads for the session (audit 2026-09-18).
  if (!AdsConsentObj || (!umpInfoFailed && !adsHeldForConsent) || umpRetryInFlight) return;
  umpRetryInFlight = (async () => {
    try {
      const info = await bounded(AdsConsentObj.requestInfoUpdate(), CONSENT_TIMEOUT_MS, null, 'ump_info_retry');
      if (info == null) return;
      umpInfoFailed = false;
      await bounded(AdsConsentObj.loadAndShowConsentFormIfRequired(), UMP_FORM_TIMEOUT_MS, null, 'ump_form_retry');
      await refreshConsentInfo();
      await releaseConsentHold();
    } catch { /* next foreground */ } finally { umpRetryInFlight = null; }
  })();
}

/** Google's EU consent policy: a way to revisit the choice. Profile shows the
 *  row only while the SDK says privacy options are REQUIRED. */
export function privacyOptionsRequired(): boolean {
  return consentInfo?.privacyOptionsRequirementStatus === 'REQUIRED';
}
export async function showPrivacyOptionsForm(): Promise<boolean> {
  if (!AdsConsentObj) return false;
  try {
    await AdsConsentObj.showPrivacyOptionsForm();
    await refreshConsentInfo();
    logEvent('ump_privacy_options', { status: consentInfo?.status ?? 'UNKNOWN' });
    return true;
  } catch { return false; }
}

/** Per-adapter init result, flattened for a Firebase event (params are limited
 *  in count and length, so this is one compact string, not one event each).
 *  Exported for the unit test. */
export function summarizeAdapterStatuses(list: unknown): { ready: number; total: number; detail: string } {
  if (!Array.isArray(list)) return { ready: 0, total: 0, detail: '' };
  const parts: string[] = [];
  let ready = 0;
  for (const s of list) {
    const st = s as { name?: string; state?: number };
    const name = String(st?.name ?? '?')
      .replace(/^com\.google\.ads\.mediation\./, '')   // com.google.ads.mediation.vungle → vungle
      .replace(/Adapter$/i, '')
      .slice(0, 24);
    const ok = st?.state === 1;                        // AdapterInitializationStateReady
    if (ok) ready += 1;
    parts.push(`${name}:${ok ? 'ok' : 'no'}`);
  }
  return { ready, total: list.length, detail: parts.join(',').slice(0, 90) };
}

// Persisted "user removed ads" flag — flip to true from the Remove-Ads IAP once
// that's wired (call setAdsRemoved(true) on a successful purchase / restore).
const REMOVE_ADS_KEY = 'ads:removed:v1';

// Frequency cap: never show two interstitials within this window, so e.g.
// finishing morning prayer and a plan day back-to-back won't double-pop.
// One shared constant across all three show paths — see constants/adPacing.
const MIN_INTERVAL_MS = MIN_AD_INTERVAL_MS;   // shared — see constants/adPacing

let adsRemoved = false;
let tempAdFreeUntilMs = 0;
const adsRemovedListeners = new Set<() => void>();
function emitAdsRemoved(): void {
  for (const fn of adsRemovedListeners) {
    try { fn(); } catch {}
  }
}
export function subscribeAdsRemoved(fn: () => void): () => void {
  adsRemovedListeners.add(fn);
  return () => { adsRemovedListeners.delete(fn); };
}
/** Set a temporary ad-free expiry (e.g., earned 24h Taste of Premium pass)
 *  without touching the permanent paid IAP flag. */
export function setTempAdFreeUntil(expiresAtMs: number): void {
  const prev = Date.now() < tempAdFreeUntilMs;
  tempAdFreeUntilMs = Number.isFinite(expiresAtMs) && expiresAtMs > 0 ? expiresAtMs : 0;
  const next = Date.now() < tempAdFreeUntilMs;
  if (prev !== next) emitAdsRemoved();
}
export function isTempAdFree(now: number = Date.now()): boolean {
  return tempAdFreeUntilMs > now;
}
/** True when ads should be suppressed (either paid IAP OR active 24h Taste pass). */
export function isAdFreeNow(now: number = Date.now()): boolean {
  return adsRemoved || tempAdFreeUntilMs > now;
}
let initialized = false;
let interstitial: any = null;
let loaded = false;
// When the simple-path interstitial loaded. AdMob refuses to show an ad older
// than ~1h, and a `loaded` flag that never expired meant every show after a
// long background failed silently, forever, until the process died — the
// CLOSED handler that reloads never fires for a show that never opened.
let loadedAt = 0;
// show() has been called on the current simple-path ad and CLOSED has not
// arrived: an ERROR in this state is a presentation REFUSED (UIKit mid-dismissal
// on iOS — the bridge resolves show() before the SDK decides; Android's
// onAdFailedToShowFullScreenContent), not a load miss.
let simpleShowing = false;
const SIMPLE_EXPIRY_MS = 50 * 60 * 1000;      // same margin as the engine / US controller
// A simple-path opportunity waiting for the next fill (see adEngine.pendingShow).
let pendingSimple: { placement: AdPlacement; until: number } | null = null;
// A load that FAILS is requested again (owner 2026-10-07: "iOS 一个广告都刷不出来").
// Until now the simple path re-requested only after a close or a refused
// present; a load error left `interstitial` set and `loaded` false, and every
// other entry (foreground, an opportunity) preloaded only when the object was
// MISSING — so the first failed load of a session (a no-fill seconds after init,
// a network blip, the EEA first request after the consent sheet) ended ads for
// the whole session, on every non-US iPhone, since the first interstitial
// (c86b447, 2026-06-04). One load in flight at a time; retries back off
// 10 → 20 → 40 → 60 s (±15 %) and a foreground or a show opportunity asks at
// once instead of waiting for the timer.
let simpleLoading = false;
let simpleFailures = 0;
let simpleRetryTimer: ReturnType<typeof setTimeout> | null = null;
/** Retry delay after the n-th consecutive failed load (pure; `rand` in [0,1)). */
export function simpleLoadRetryDelayMs(failures: number, rand: number = Math.random()): number {
  const base = Math.min(10_000 * 2 ** Math.max(0, failures - 1), 60_000);
  return Math.round(base * (0.85 + rand * 0.3));
}
function clearSimpleRetry(): void {
  if (simpleRetryTimer != null) { clearTimeout(simpleRetryTimer); simpleRetryTimer = null; }
}
function scheduleSimpleRetry(ms: number): void {
  clearSimpleRetry();
  simpleRetryTimer = setTimeout(() => {
    simpleRetryTimer = null;
    if (!adsRemoved && !loaded && !simpleLoading) preload();
  }, ms);
}
let lastShownAt = 0;

// Onboarding interstitial state — independent of the regular path.
let onboardingInterstitial: any = null;
let onboardingLoaded = false;
let onboardingShown = false;
let onboardingShowing = false;   // same meaning as simpleShowing, for the first-open unit
let onboardingRetries = 0;

// Bumped on every GRANT. A revoke path captures this before its store queries
// and bails if it changed meanwhile — otherwise a launch-time check that started
// before a purchase could resume afterwards and undo it.
let grantGeneration = 0;
export function adsGrantGeneration(): number { return grantGeneration; }
/** GMA has finished (or skipped) its init: a show path exists. The launch
 *  overlay's cold-start ad waits for this before it asks (adFrequency). */
export function adsInitialized(): boolean { return initialized; }

export async function setAdsRemoved(value: boolean): Promise<void> {
  if (value) grantGeneration += 1;
  const changed = adsRemoved !== value;
  adsRemoved = value;
  if (changed) emitAdsRemoved();
  setUserProps({ ads_removed: value ? 'on' : 'off' });   // payer cohort for BigQuery
  // Tear the request machinery down on purchase so tickers + cached/in-flight
  // ads stop immediately (not just no-op behind the flag).
  if (value) {
    clearSimpleRetry();
    try { stopUsController(); } catch {}
    try { stopAdEngine(); } catch {}
    try { stopAppOpenAd(); } catch {}
  }
  try { await AsyncStorage.setItem(REMOVE_ADS_KEY, value ? '1' : '0'); } catch {}
}

export function areAdsRemoved(): boolean {
  return adsRemoved;
}

// Device-region detection (no extra dependency — reads the OS locale via RN's
// built-in native modules). Used to route US users through the waterfall
// controller. NOTE: this is the DEVICE region, a client-side proxy for the
// ad-serving country (which AdMob ultimately decides by IP). Good enough for
// the US-only rollout; swap for a real geo/IP signal later if needed.
export function isUsUser(): boolean {
  return deviceRegion() === 'US';
}

// Initialize the SDK once at app launch and preload the first interstitial.
export async function initAds(): Promise<void> {
  if (initialized) return;
  try {
    const stored = await AsyncStorage.getItem(REMOVE_ADS_KEY);
    // ONE-WAY: only ever turn the flag ON from storage. initIap runs in the same
    // tick and may grant the entitlement in memory before its setItem commits —
    // assigning `stored === '1'` here would overwrite that grant and serve ads
    // to a paying user for the whole session.
    if (stored === '1' && !adsRemoved) {
      adsRemoved = true;
      emitAdsRemoved();
    }
  } catch { /* default: ads on */ }
  if (!mobileAdsFn) return;
  if (adsRemoved) { initialized = true; return; }
  // Before the first ad can show: was the last process killed under one?
  installAdWatchdog();
  void checkAdDeathOnLaunch();
  // Impression-level revenue plumbing. BOTH must be in memory before the first
  // ad can serve: the accumulators (so a mid-day relaunch resumes instead of
  // re-firing today's LTV tiers) and the config (so the very first impression
  // already knows whether WE own `ad_impression` on this platform). Both read
  // from cache only — the network refresh below is fire-and-forget.
  // Bounded like every other await in this function: neither call can reject,
  // but a wedged AsyncStorage would hang here forever, and `initialized` would
  // never flip — no preload, no onboarding ad, no US controller. Invisible
  // zero-revenue for the session, which is worse than missing accumulators.
  // On timeout adRevenue stays un-hydrated, and its `hydrated` gate makes that
  // degrade to "don't persist" rather than "overwrite good state with empty".
  try {
    await bounded(Promise.all([initAdRevenue(), hydrateAdRevenueConfig()]), 2000, undefined, 'ad_revenue_state');
  } catch {}
  if (isFirstRun()) {
    // Fresh install: there is no cached config, so `manualAdImpression` is
    // whatever was baked into the binary. If the AdMob link state has changed
    // since this build shipped, every impression until the first fetch lands is
    // double- or zero-counted. Wait briefly — no ad can serve this fast anyway
    // — then proceed regardless.
    await bounded(refreshAdRevenueConfig(), 3000, undefined, 'ad_config');
  } else {
    void refreshAdRevenueConfig().catch(() => {});
  }
  try {
    // UMP consent. Two orders, on purpose:
    //  • ANDROID (ad-request spec v1.0): UMP runs IN PARALLEL with SDK init and
    //    never blocks any request. A request that goes out before the TCF
    //    signal lands simply serves non-personalized; once the form is done the
    //    SDK carries the signal automatically. Owner-confirmed trade-off.
    //  • iOS: serial — GDPR form, THEN the ATT prompt, THEN SDK init. App.tsx
    //    already ran this exact sequence at app root (5.1.1(iv), 2026-08-26:
    //    GDPR must precede ATT); both awaits below are the SAME one-shots, so
    //    they resolve instantly there and only matter if a future caller
    //    reaches initAds first.
    if (Platform.OS === 'android') void ensureUmpConsentGathered();
    else await ensureUmpConsentGathered();
    // iOS App Tracking Transparency — prompt AFTER the GDPR form (Apple,
    // 5.1.1(iv): a user who tapped "Ask App Not to Track" must not then face a
    // consent sheet that reads as asking to track again; GDPR-first needs no
    // wording change) and BEFORE the GMA SDK reads the IDFA. On "granted" AdMob
    // serves personalized ads + the real IDFA; on denied/restricted it serves
    // non-personalized (the app still works fully). REQUIRED because App
    // Privacy declares tracking (IDFA). No-op on Android. Awaited so the SDK
    // inits with the resolved authorization status; bounded so a prompt the
    // user never answers (app backgrounded mid-prompt) can't strand ad init.
    if (Platform.OS === 'ios') {
      try { await bounded(ensureAttRequested(), ATT_TIMEOUT_MS, 'unknown', 'att'); }
      catch { /* never block ads/app on ATT */ }
    }
    // iOS: no SDK init and no request until consent allows it (see the
    // consent block above). retryUmpConsentIfNeeded starts the stack later.
    if (!consentAllowsAds()) {
      adsHeldForConsent = true;
      logEvent('ads_held_for_consent', { status: consentInfo?.status ?? 'none' });
      return;
    }
    await startAdStack();
  } catch { /* never crash on ads init */ }
}

// SDK initialize + the per-platform routes. Split from initAds so a held iOS
// stack can start later, once consent allows requests.
async function startAdStack(): Promise<void> {
  if (initialized || !mobileAdsFn) return;
  try {
    // The mediation-adapter hazard lives here — see the note on INIT_TIMEOUT_MS.
    // `statuses` is one entry per adapter the SDK found and tried to bring up.
    const statuses = await bounded(mobileAdsFn().initialize(), INIT_TIMEOUT_MS, null, 'gma_init');
    initialized = true;   // proceed even on timeout — see the note above

    // Per-adapter readiness, straight to Firebase. This is how you verify a
    // mediation config WITHOUT a device: an adapter that's in the binary but has
    // no AdMob mediation group yet reports NOT_READY here, and once you finish
    // configuring it in the console it flips to ok on the next launch. Also the
    // first thing to look at if a network mysteriously never gets fill.
    if (statuses) {
      const { ready, total, detail } = summarizeAdapterStatuses(statuses);
      logEvent('ads_adapters', { ready, total, detail });
    }
    // ── ANDROID: the ad-request-spec engine, ALL regions, dev builds included
    // (owner decision 2026-08-05: live units only — the ladders have no TestIds
    // equivalents; register debug devices as AdMob test devices instead). It
    // owns the newbie unit too, so the legacy per-platform preloads below are
    // iOS-only now. The engine logs its own ads_route.
    if (Platform.OS === 'android' && InterstitialAdCls) {
      await bounded(hydrateAdValueStore(), 2000, undefined, 'ad_value_store');
      void startAdEngine({ Interstitial: InterstitialAdCls, AdEventType: AdEventTypeEnum, isAdsRemoved: () => isAdFreeNow() });
      if (AppOpenAdCls) {
        startAppOpenAd({ AppOpenAd: AppOpenAdCls, AdEventType: AdEventTypeEnum, TestIds: TestIdsObj, isAdsRemoved: () => isAdFreeNow() });
      }
      return;
    }

    // ── iOS (untouched until its own unit set arrives): US → the 26-unit
    // waterfall controller (LIVE units, hence !__DEV__ — verify via TestFlight
    // or an AdMob test device); everyone else → the single-unit preload. The
    // onboarding unit loads first, in parallel, as its own request.
    preloadOnboarding();
    const region = deviceRegion();
    const useController = region === 'US' && Platform.OS === 'ios' && !!InterstitialAdCls && !__DEV__;
    logEvent('ads_route', { region: region ?? 'unknown', path: useController ? 'us_controller' : 'preload' });
    if (useController) {
      startUsController({ Interstitial: InterstitialAdCls, AdEventType: AdEventTypeEnum, isAdsRemoved: () => isAdFreeNow() });
    } else {
      preload();
    }
  } catch { /* never crash on ads init */ }
}

/**
 * Attach the impression-level-revenue listener to an ad object.
 *
 * Attached at CREATE time and never removed: the docs are explicit that a
 * listener added later can miss the callback, and some mediation adapters
 * deliver PAID *after* the ad is dismissed — a listener torn down on close
 * would silently drop that revenue. Never throws.
 */
function attachPaidListener(ad: any, adUnitName: string): void {
  try {
    if (!ad || !AdEventTypeEnum?.PAID) return;
    let paidSeen = false;
    ad.addAdEventListener(AdEventTypeEnum.PAID, (e: any) => {
      if (paidSeen) return;                    // one impression = one accrual
      paidSeen = true;
      onAdPaid({
        value: e?.value,
        currency: e?.currency,
        precision: e?.precision,
        format: 'interstitial',
        adUnitName,
      });
    });
  } catch { /* older client without PAID → no revenue data, but ads still run */ }
}

function preload(): void {
  if (!InterstitialAdCls || adsRemoved) return;
  if (simpleLoading) return;                  // one request in flight at a time
  clearSimpleRetry();
  try {
    // No manual requestNonPersonalizedAdsOnly: with UMP integrated (initAds
    // gathers consent first), the SDK reads the user's consent (IAB TCF string)
    // and automatically serves personalized vs non-personalized per their choice
    // and region — forcing non-personalized here would needlessly drop revenue
    // for users who DID consent.
    const unit = currentSimpleUnit();
    interstitial = InterstitialAdCls.createForAdRequest(unit.id, {});
    loaded = false;
    interstitial.addAdEventListener(AdEventTypeEnum.LOADED, () => {
      simpleLoading = false;
      simpleFailures = 0;
      iosWwTierIdx = 0;
      loaded = true;
      loadedAt = Date.now();
      // A breadcrumb, not a metric: the 2026-09-28 iOS crash (dev-guide §12)
      // struck 7–10 s after `ads_route preload` with nothing logged in
      // between, so the load RESULT is written too — the next report shows
      // whether the ad response had already arrived.
      logEvent('ad_loaded', { path: 'simple', unit: unit.name });
      if (pendingSimple) {
        const p = pendingSimple;
        pendingSimple = null;
        if (Date.now() <= p.until) maybeShowInterstitial(p.placement);
      }
    });
    // When the user closes the ad, immediately preload the next one.
    interstitial.addAdEventListener(AdEventTypeEnum.CLOSED, () => { simpleShowing = false; loaded = false; iosWwTierIdx = 0; setInterstitialVisible(false); preload(); });
    // A LOAD error is not a close: clearing the visible flag here lied while
    // another unit's ad was genuinely on screen (the first-open gate then
    // released early; the 45s stuck-timer accounting was skewed). CLOSED and
    // the visibility module's own failsafe own the flag (swarm 2026-08-22).
    // A PRESENT refused after show() is the one exception (review 2026-09-28):
    // it arrives here too — never as a rejection, the bridge resolved show()
    // before UIKit answered — and the ad is spent. Drop the flag we raised
    // ourselves and replace the ad, or the 45 s failsafe owns the screen:
    // prompts refused, the launch replay holding, a hot start misattributed.
    interstitial.addAdEventListener(AdEventTypeEnum.ERROR, (e: any) => {
      loaded = false;
      if (!simpleShowing) {
        // A load failure (the same event carries a refused present below):
        // on non-US iOS prod, step quickly down through HB_ios_splash_ww_04→00
        // before backing off; otherwise retry with exponential backoff.
        simpleLoading = false;
        if (Platform.OS === 'ios' && !__DEV__ && iosWwTierIdx + 1 < IOS_WW_UNITS.length) {
          iosWwTierIdx += 1;
          logEvent('ad_load_failed', { path: 'simple', unit: unit.name, code: String(e?.code ?? e?.message ?? '').slice(0, 60), step_down: iosWwTierIdx });
          scheduleSimpleRetry(1200);
          return;
        }
        iosWwTierIdx = 0;
        simpleFailures += 1;
        const retryMs = simpleLoadRetryDelayMs(simpleFailures);
        logEvent('ad_load_failed', { path: 'simple', unit: unit.name, code: String(e?.code ?? e?.message ?? '').slice(0, 60), retry_s: Math.round(retryMs / 1000) });
        scheduleSimpleRetry(retryMs);
        return;
      }
      simpleLoading = false;
      simpleShowing = false;
      setInterstitialVisible(false);
      logEvent('ad_show_failed', { path: 'simple' });
      preload();
    });
    // Impression-level ad revenue — the worldwide path (every non-US user and
    // all of iOS), which until now captured NO revenue at all.
    //
    // Subscribed LAST and in its own try/catch on purpose: the library THROWS
    // on an unknown event type, so on a dev client built before PAID existed
    // `AdEventTypeEnum.PAID` is undefined and this call blows up. Higher in the
    // function that would have skipped LOADED/CLOSED/ERROR and load() itself —
    // turning "no revenue data" into "no ads at all". Analytics must never be
    // able to take the ad stack down with it.
    attachPaidListener(interstitial, unit.name);
    simpleLoading = true;
    interstitial.load();
  } catch { simpleLoading = false; /* swallow — the next foreground / opportunity asks again */ }
}

function preloadOnboarding(): void {
  if (!InterstitialAdCls || adsRemoved || onboardingShown) return;
  try {
    onboardingInterstitial = InterstitialAdCls.createForAdRequest(ONBOARDING_INTERSTITIAL_UNIT_ID, {});
    onboardingLoaded = false;
    onboardingInterstitial.addAdEventListener(AdEventTypeEnum.LOADED, () => {
      onboardingLoaded = true;
      // First-open loading gate (owner 2026-08-22): tell it a fill landed.
      if (firstOpenGateActive()) gateSignalFill();
    });
    onboardingInterstitial.addAdEventListener(AdEventTypeEnum.CLOSED, () => { onboardingShowing = false; onboardingLoaded = false; setInterstitialVisible(false); });
    onboardingInterstitial.addAdEventListener(AdEventTypeEnum.ERROR, (e: any) => {
      onboardingLoaded = false;
      // A present refused after show() (see the simple path above): the unit
      // is spent, the once-latch stays burned, and the first-open gate must
      // see the flag drop so the loading screen can leave.
      if (onboardingShowing) {
        onboardingShowing = false;
        setInterstitialVisible(false);
        logEvent('ad_show_failed', { path: 'onboarding' });
        return;
      }
      // First-open loading gate: classify the miss the same way the engine
      // does — connectivity retries, a REAL no-fill starts the 3s grace.
      if (firstOpenGateActive()) {
        const es = String(e?.code ?? e?.message ?? '').toLowerCase();
        gateSignalError(es.includes('network') || es.includes('timeout') ? 'network' : 'nofill');
      }
      // Fresh units no-fill often; a few spaced retries raise the odds it's
      // ready before onboarding ends. Latches off for good once shown.
      // While the FIRST-OPEN LOADING GATE is active the retries are UNBOUNDED
      // (swarm 2026-08-22 HIGH): on iOS this unit is the gate's only signal
      // source, and a capped retry made the network hold a dead end — four
      // network errors and the connection-restored promise could never be
      // kept. Android keeps its promise through the engine's own backoff.
      if ((onboardingRetries < 3 || firstOpenGateActive()) && !onboardingShown) {
        onboardingRetries += 1;
        setTimeout(() => { if (!onboardingShown) preloadOnboarding(); }, 8000);
      }
    });
    // First-open impression — the single highest-value one for LTV modelling,
    // since it is the only ad a same-day churner ever sees. Subscribed last;
    // see the note in preload().
    attachPaidListener(onboardingInterstitial, 'onboarding_first');
    onboardingInterstitial.load();
  } catch { /* attempts simply no-op */ }
}

// Manual retry for the first-open loading gate's network dialog (owner
// 2026-08-22): give the Try-again button something real to do. Android's
// engine already self-paces its retries; on iOS re-kick the onboarding unit
// unless one is already loaded or shown. Throttled so button-mashing can't
// stack parallel loads.
let lastKickAt = 0;
export function kickFirstOpenLoad(): void {
  if (adsRemoved || onboardingShown) return;
  if (isAdEngineActive()) return;                 // engine retries on its own backoff
  if (onboardingLoaded) return;                   // a fill is already waiting
  const now = Date.now();
  if (now - lastKickAt < 3_000) return;
  lastKickAt = now;
  preloadOnboarding();
}

// Show the dedicated first-open interstitial ONCE. Returns true if it showed.
// Callers (the onboarding flow) attempt right after the welcome screen and
// then on each later step transition until it succeeds — it can never fire
// twice (onboardingShown latches) and never fires after onboarding because
// the flow stops calling. Bypasses the interval cap (nothing can have shown
// before it on a first open) but SETS lastShownAt so the next regular
// interstitial keeps its distance.
export function maybeShowOnboardingInterstitial(): boolean {
  if (isAdFreeNow() || !initialized || onboardingShown) return false;
  // ANDROID: the engine owns the newbie unit now. This shows the best cached ad
  // (usually the newbie fill on a first open), bypassing the interval floor — nothing
  // can have shown before it — while still starting the interval clock. The
  // once-per-onboarding latch stays HERE: the unit itself is reusable under the
  // new spec, but the onboarding flow still only interrupts once.
  if (isAdEngineActive()) {
    if (!engineOnShowOpportunity('onboarding_first', true)) return false;
    onboardingShown = true;
    lastShownAt = Date.now();
    noteInterstitialShown();
    return true;
  }
  if (!onboardingInterstitial || !onboardingLoaded) return false;
  if (AppState.currentState !== 'active') return false;
  try {
    onboardingShowing = true;
    settleShow(onboardingInterstitial.show(), () => { onboardingShowing = false; onboardingLoaded = false; });
    setInterstitialVisible(true, 'onboarding_first');
    onboardingShown = true;
    lastShownAt = Date.now();
    noteInterstitialShown();
    logEvent('ad_impression_custom', { format: 'interstitial', placement: 'onboarding_first' });
    return true;
  } catch { return false; }
}

// `show()` resolves/rejects ASYNCHRONOUSLY on the native side ('not-ready',
// 'nil-vc', a UIKit presentation refused mid-dismissal). The simple path used
// to ignore that promise: a refused show left the visible flag up for the
// 45 s failsafe, and the launch replay waited on it. Now a rejection clears
// the flag and lets the caller drop the ad object.
function settleShow(r: unknown, onRejected: () => void): void {
  const p = r as { then?: unknown; catch?: (fn: () => void) => unknown } | undefined;
  if (p && typeof p.then === 'function' && typeof p.catch === 'function') {
    p.catch(() => { setInterstitialVisible(false); onRejected(); });
  }
}

// ── iOS: never present from a screen you are about to dismiss ────────────────
// react-native-google-mobile-ads presents an interstitial from the TOPMOST
// presented view controller (RNGoogleMobileAdsCommon.currentViewController),
// and every `presentation: 'fullScreenModal'` screen of ours IS a presented
// view controller. Dismissing such a screen — popToTop / goBack / replace —
// takes down everything presented on top of it, the ad included: the
// gospel_end ad opened and died in the same instant (owner report 2026-09-24,
// a serious policy exposure). UIKit also refuses a presentation while a
// dismissal animates. So a call site that LEAVES a screen navigates first and
// presents only after the transition has settled (slide_from_bottom is 320 ms).
// Android interstitials are Activities of their own and never share this
// fate — immediate there. The interval floor, the foreground check and the
// remove-ads flag are all re-applied at fire time inside maybeShowInterstitial.
export function navSettleDelayMs(os: string = Platform.OS): number {
  return os === 'ios' ? 500 : 0;
}

export function showInterstitialAfterNavigation(placement: AdPlacement = 'unknown', opts?: { waitForFillMs?: number }): void {
  const delay = navSettleDelayMs();
  if (delay === 0) { maybeShowInterstitial(placement, opts); return; }
  // JS idle FIRST, then the native settle (2026-09-29). The 500 ms used to
  // start at the call — but the call sits right after `navigate()`, and the
  // native transition only starts once React has committed the new state. On
  // a slow phone that commit (the home screen re-rendering under a popToTop)
  // can take longer than the delay, so the ad presented from the screen that
  // was STILL about to be dismissed and died with it — "the ad opened and was
  // killed" (owner, 2026-09-29). runAfterInteractions waits for the JS thread
  // to drain; the 500 ms then covers the animation itself.
  InteractionManager.runAfterInteractions(() => {
    setTimeout(() => { try { maybeShowInterstitial(placement, opts); } catch { /* never throw from a timer */ } }, delay);
  });
}

// ── iOS: never present while a sheet / RN Modal is up ────────────────────────
// The bridge presents from the TOPMOST presented view controller, and an RN
// <Modal> is one. An interstitial presented from a Modal's controller lives
// exactly as long as that Modal: the share sheet closing itself when she comes
// back from WhatsApp (the hot-start ad had presented over it 600 ms earlier),
// a sheet a flow closes on its own — the ad is dismissed mid-play with it
// (owner 2026-09-29: "广告没有播放完就被杀死了"). So on iOS an opportunity that
// finds a sheet open (promptSurface.sheetOpen, every sheet/Modal registers via
// useSheetSurface) is PARKED and re-run the moment the sheet closes, inside
// SHEET_DEFER_MS; after that it is dropped — a natural break she has walked
// away from must not fire minutes later. Android interstitials are Activities
// of their own and never share a Modal's fate.
export const SHEET_DEFER_MS = 8_000;
export function presenterBlockedBySheet(os: string, sheetIsOpen: boolean): boolean {
  return os === 'ios' && sheetIsOpen;
}
let pendingSheetShow: { placement: AdPlacement; opts?: { waitForFillMs?: number }; until: number } | null = null;
let offSheet: (() => void) | null = null;
function parkBehindSheet(placement: AdPlacement, opts?: { waitForFillMs?: number }): void {
  pendingSheetShow = { placement, opts, until: Date.now() + SHEET_DEFER_MS };
  if (offSheet) return;                       // already listening
  offSheet = onPromptSurfaceChange(() => {
    const p = pendingSheetShow;
    if (!p || sheetOpen()) return;
    pendingSheetShow = null;
    offSheet?.(); offSheet = null;
    if (Date.now() > p.until) return;         // she has moved on
    try { maybeShowInterstitial(p.placement, p.opts); } catch { /* never throw from a listener */ }
  });
}

// Show an interstitial at a natural break (e.g. after Amen, after finishing a
// plan day). Respects the remove-ads flag and the frequency cap, and silently
// no-ops if no ad is loaded yet (a fresh one is always preloading for next time).
// A call site that navigates away in the same tick must use
// showInterstitialAfterNavigation instead (iOS presented-controller rule above).
export function maybeShowInterstitial(placement: AdPlacement = 'unknown', opts?: { waitForFillMs?: number }): void {
  if (isAdFreeNow() || !initialized) return;
  if (presenterBlockedBySheet(Platform.OS, sheetOpen())) { parkBehindSheet(placement, opts); return; }
  const waitMs = opts?.waitForFillMs ?? 0;
  // ANDROID launch / hot-start: prefer native App Open Ad (HB_appopen_001..004)
  // when cached & fresh; falls through seamlessly to the interstitial engine
  // if no App Open fill is ready so fill rate never regresses.
  if (Platform.OS === 'android' && (placement === 'cold_start' || placement === 'app_open')) {
    if (maybeShowAppOpenAd(placement)) return;
  }
  // ANDROID: the spec engine (own cache, shared interval floor, paid-side impression
  // logging). Returns silently if nothing is cached yet — unless asked to wait
  // for the next fill (hot start).
  if (isAdEngineActive()) { engineOnShowOpportunity(placement, false, waitMs); return; }
  // iOS US: the waterfall controller (own cache, frequency cap,
  // impression-level logging). Returns silently if nothing is cached yet —
  // unless asked to wait for the next fill (the cold start's cache is empty
  // by definition; an overnight return's was evicted — review 2026-09-24).
  if (isUsControllerActive()) { usOnShowOpportunity(placement, waitMs); return; }
  // Non-US simple path: show the single preloaded interstitial.
  if (loaded && Date.now() - loadedAt >= SIMPLE_EXPIRY_MS) {
    // Too old for AdMob to show — replace it instead of failing the show.
    loaded = false;
    preload();
  }
  if (!interstitial || !loaded) {
    if (!interstitial || !simpleLoading) preload();   // nothing in flight → ask now
    pendingSimple = waitMs > 0 ? { placement, until: Date.now() + waitMs } : null;
    return;
  }
  pendingSimple = null;
  if (AppState.currentState !== 'active') return;   // never show off-foreground
  const now = Date.now();
  if (now - lastShownAt < MIN_INTERVAL_MS) return;
  try {
    simpleShowing = true;
    settleShow(interstitial.show(), () => { simpleShowing = false; loaded = false; preload(); });
    setInterstitialVisible(true, placement);
    lastShownAt = now;
    noteInterstitialShown();
    // NOT `ad_impression` — that's a Firebase auto-collected reserved event
    // (AdMob link). `placement` distinguishes the two call sites.
    logEvent('ad_impression_custom', { format: 'interstitial', placement });
  } catch { /* if show fails, the CLOSED/ERROR handlers will reload */ }
}

/** The surface that asked with a fill wait is gone (the launch overlay faded
 *  on its 11 s cap while the request was still waiting): a fill that lands
 *  now must not present over the home screen unprompted. All three paths. */
export function cancelPendingFillWait(): void {
  pendingSimple = null;
  pendingSheetShow = null;
  try { engineCancelPendingShow(); } catch {}
  try { usCancelPendingShow(); } catch {}
}

/** The app came to the foreground (adFrequency's AppState handler): refresh
 *  every ad path at once — expired ads out, replacements requested — so a
 *  hot-start opportunity a moment later finds something to show. */
export function adsOnForeground(): void {
  if (adsRemoved) return;
  retryUmpConsentIfNeeded();
  if (!initialized) return;
  appOpenOnForeground();
  if (isAdEngineActive()) { engineOnForeground(); return; }
  if (isUsControllerActive()) return;                 // own tickers + 50-min eviction
  if (loaded && Date.now() - loadedAt >= SIMPLE_EXPIRY_MS) { loaded = false; preload(); }
  else if (!interstitial || (!loaded && !simpleLoading)) preload();
}
