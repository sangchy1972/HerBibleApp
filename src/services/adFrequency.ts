// ─────────────────────────────────────────────────────────────────────────────
// Engagement-based interstitial triggers (US monetization).
//
// Three EXTRA show triggers layered on top of the baseline (prayer_end / plan_end,
// which fire for everyone):
//   • Navigation: every 3rd qualifying screen transition. AGGRESSIVE, and
//     therefore still gated to established users — day 0–2 gentle, day ≥ 3 on.
//   • Churn (owner 2026-08-09): MORE than 5 screen switches AND ≥60s since the
//     last ad. Counts EVERY switch — the tab-run collapse below is exactly what
//     left pure tab-hopping (prayer→bible→plan→profile→…) unmonetized, since a
//     whole run collapses to +1 and never reaches the every-3rd threshold. No day
//     gate: the owner specified two conditions and only two.
//   • Hot start: returning to the foreground after ≥15s in the background.
//     EVERY USER from day 0 (owner decision 2026-08-08 — previously day ≥ 3).
//     It rides the same global floor (constants/adPacing) + foreground check as every other
//     placement, and the store-review excursion is still exempt, so the widening
//     is a reach change, not a frequency change.
//
// Counting rules (per product decision). The two nav counters SHARE the exclusion
// rule and nothing else — see reduceNavigation, which is pure and tested:
//   • Transitions into/out of flow & utility screens never count and never trigger,
//     for EITHER counter (prayer/reading/plan flows already show an ad at their end;
//     never interrupt the remove-ads / settings / help screens). This is the one
//     place Play's Disruptive Ads exposure is actually bounded — do not widen it.
//   • `nav` counter: a run of CONSECUTIVE tab↔tab switches counts +1 TOTAL no matter
//     how many tabs are tapped, until a non-tab screen breaks the run. Any transition
//     touching a non-tab "browse" screen (Streak/Achievement/…) counts +1 normally.
//     Only advances for day ≥ 3 users.
//   • `churn` counter: +1 for EVERY switch, no collapsing, every day. This is the
//     whole point of it — see the trigger list above.
// When both are due on the same transition only ONE ad is asked for, and both
// counters reset.
//
// The actual show + frequency floor + foreground check live in ads.ts /
// usInterstitial.ts; this module only decides WHEN to call maybeShowInterstitial.
// ─────────────────────────────────────────────────────────────────────────────

import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { maybeShowInterstitial, showInterstitialAfterNavigation, adsOnForeground, adsInitialized, areAdsRemoved, isAdFreeNow, isFirstAmenAdUnlocked } from './ads';
import { msSinceLastInterstitial, isInterstitialVisible, onInterstitialVisibility } from './interstitialVisibility';
import { peekPendingRoute } from './pendingNotifRoute';
import {
  DAY1_AD_INTERVAL_MS,
  DAY2_AD_INTERVAL_MS,
  DAY3_PLUS_AD_INTERVAL_MS,
  setAdPacingDayIndex,
  type AdPlacement,
} from '../constants/adPacing';

function isAdFreeSafe(): boolean {
  return typeof isAdFreeNow === 'function' ? isAdFreeNow() : areAdsRemoved();
}

function isFirstAmenUnlockedSafe(): boolean {
  return typeof isFirstAmenAdUnlocked === 'function' ? isFirstAmenAdUnlocked() : true;
}

const INSTALL_KEY = 'ads:firstLaunchYmd';
// Calendar-day index since install (Day 1 = 0, Day 2 = 1, Day 3 = 2):
//   • Day 1 (index 0): gentle retention tier — zero nav/churn ads, relaxed 60s
//     hot-start threshold, 90s global cooldown (after First-Amen unlock).
//   • Day 2 (index 1): transitional tier — 6-switch nav_churn, 15s hot-start,
//     60s global cooldown.
//   • Day 3+ (index >= 2): aggressive monetization tier — 4-switch nav_churn
//     (every 4 screen transitions, no tab collapsing), 3-switch deep nav,
//     15s hot-start, 45s global cooldown.
const AGGRESSIVE_FROM_DAY = 2;     // Day 3+ (natural 3rd calendar day)
const NAV_EVERY = 3;               // Day 3+ non-tab browse transitions
const HOTSTART_MIN_BG_MS = 15_000;
const DAY1_HOTSTART_MIN_BG_MS = 60_000;

export interface DayAdPolicy {
  navEnabled: boolean;
  churnEnabled: boolean;
  churnSwitches: number;
  churnQuietMs: number;
  hotStartMinBgMs: number;
  minIntervalMs: number;
}

/** PURE: lifecycle-day display pacing policy (Day 1 gentle → Day 2 → Day 3+ aggressive). */
export function navPolicyForDay(dayIndex: number): DayAdPolicy {
  if (dayIndex <= 0) {
    return {
      navEnabled: false,
      churnEnabled: false,
      churnSwitches: Infinity,
      churnQuietMs: DAY1_AD_INTERVAL_MS,
      hotStartMinBgMs: DAY1_HOTSTART_MIN_BG_MS,
      minIntervalMs: DAY1_AD_INTERVAL_MS,
    };
  }
  if (dayIndex === 1) {
    return {
      navEnabled: false,
      churnEnabled: true,
      churnSwitches: 6,
      churnQuietMs: DAY2_AD_INTERVAL_MS,
      hotStartMinBgMs: HOTSTART_MIN_BG_MS,
      minIntervalMs: DAY2_AD_INTERVAL_MS,
    };
  }
  return {
    navEnabled: true,
    churnEnabled: true,
    churnSwitches: 4,
    churnQuietMs: DAY3_PLUS_AD_INTERVAL_MS,
    hotStartMinBgMs: HOTSTART_MIN_BG_MS,
    minIntervalMs: DAY3_PLUS_AD_INTERVAL_MS,
  };
}

// Bottom tabs — consecutive switches among these collapse to a single count.
const TABS = new Set(['prayer', 'bible', 'plan', 'profile']);
// Flow + utility screens: never count, never interrupt.
const EXCLUDED = new Set([
  'PrayerFlow', 'GospelPsalm', 'MoodDashboard', 'PlanDayWalk', 'PlanVerseRead', 'PlanDayDone',
  'RemoveAds', 'HelpCenter', 'HelpAnswer', 'AboutUs', 'Policy', 'Notifications', 'AddWidget',
  // Topics fires its own `topic_page` on every forward step (2026-09-24); if
  // these still counted, the synchronous nav request would present first on
  // iOS and the floor would drop topic_page — the impression would read as
  // `nav`. Same reasoning as the quiz screens below.
  'Topics', 'TopicGuide', 'TopicQuestion',
  // Quiz is a flow like the others now: it shows its own interstitial on the
  // retry transition. Left countable, entering and leaving it would trip the
  // every-3rd-navigation ad within seconds of the one the retry just fired, and
  // the global floor (constants/adPacing) would silently drop one of the two.
  'Quiz', 'QuizProgress', 'PuzzleCollection', 'CardCollection',
  // Scripture Memory is a focused 3-step practice flow with its own natural
  // `memory_end` interstitial on exit after completion (v1.8.0 A2).
  'ScriptureMemory',
  // Her Story's reader fires its own plan_end ad on Complete (dev-guide §11d),
  // exactly like PlanDayDone; the False Friends card is a quiz-before-answer
  // flow that must not be interrupted on the way in (§11e, spec §3). Their
  // browse surfaces (StoryArchive, the deck index) stay countable.
  'Story', 'BibleStory', 'FalseFriendsCard', 'FalseFriendsDone',
  // The prayer journal never carries an ad and coming and going must not
  // count toward the navigation interstitial (handoff-prayer-journal §6).
  'PrayerJournal',
  // Night Sanctuary (bedtime calm space), Daily Affirmations, and Grace Walk
  // (contemplative board with its own step pacing) must never be interrupted
  // by a navigation interstitial.
  'NightSanctuary', 'Affirmations', 'GraceWalk',
]);

let installYmd = '';
let lastRoute: string | null = null;
// Live flag set by RootNavigator while OnboardingFlow is mounted on screen so
// hot-start ads never interrupt onboarding (e.g. switching to email for magic
// link sign-in) without altering Day-0 post-onboarding hot-start behavior.
let onboardingVisible = false;
export function setOnboardingVisible(active: boolean): void {
  onboardingVisible = active;
}
// In-memory and per-process on purpose — NOT persisted. Persisting churnCount
// would mean 5 switches today plus one tomorrow earns an ad on the first tap of a
// fresh launch, which is the interruption pattern we most want to avoid. It does
// survive backgrounding (the process is still alive), which is intended: the
// hot-start ad restarts the 60s clock anyway.
let counters: NavCounters = { navCount: 0, churnCount: 0, lastWasTabSwitch: false };
let bgAt: number | null = null;
let appStateSub: { remove: () => void } | null = null;

function ymd(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00').getTime();
  const db = new Date(b + 'T00:00:00').getTime();
  if (isNaN(da) || isNaN(db)) return 0;
  return Math.max(0, Math.round((db - da) / 86_400_000));
}

/** Calendar days since first launch (install day = 0). */
export function installDayIndex(): number {
  if (!installYmd) return 0;
  return daysBetween(installYmd, ymd());
}

/**
 * True only on the very first calendar day. Used by App.tsx to exempt fresh
 * installs from the Android ads-init deferral: onboarding_first MUST land
 * before onboarding ends, and a fresh install is simultaneously the slowest
 * init path and the only session with onboarding — adding 6s there loses the
 * impression permanently, while the ANR cohort (existing users' daily cold
 * starts) keeps the deferral. Reads storage directly so it does not depend on
 * initAdFrequency having run; unknown → false, the deferral-keeping direction.
 */
export async function isInstallDay(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(INSTALL_KEY);
    return !v || v === ymd();
  } catch { return false; }
}

/**
 * The install-day exemption's real purpose is the FIRST-OPEN ad — so a user
 * who killed the app mid-onboarding and reopened on day 1+ deserves it too
 * (swarm 2026-08-22: with the 6s deferral they reached the loading gate's
 * 12s watchdog with the SDK barely started). Reads the onboarding flag
 * directly, same no-init-dependency contract as isInstallDay.
 */
export async function isFirstOpenUser(): Promise<boolean> {
  try {
    const done = await AsyncStorage.getItem('onboarding:done:v1');
    return done !== '1';
  } catch { return false; }
}
/** The NAV trigger is only for established (day ≥ 3) users. The hot-start
 *  trigger deliberately does NOT consult this — it fires for everyone. */
function isAggressive(): boolean {
  return installDayIndex() >= AGGRESSIVE_FROM_DAY;
}

export async function initAdFrequency(): Promise<void> {
  try {
    const v = await AsyncStorage.getItem(INSTALL_KEY);
    if (v) installYmd = v;
    else { installYmd = ymd(); AsyncStorage.setItem(INSTALL_KEY, installYmd).catch(() => {}); }
  } catch { installYmd = ymd(); }
  setAdPacingDayIndex(installDayIndex());
  if (appStateSub == null) appStateSub = AppState.addEventListener('change', onAppState);
}

export type NavCounters = { navCount: number; churnCount: number; lastWasTabSwitch: boolean };

/**
 * PURE: what one A→B transition does to both nav counters, and which ad (if any)
 * it earns. Exported for tests — two counters with different counting rules,
 * different thresholds and different floors racing on the same event is exactly
 * the kind of interaction that cannot be verified by reading it.
 *
 * `msSinceAd` is time since the last interstitial ACTUALLY presented (shared
 * clock in interstitialVisibility), not since the last time we asked for one.
 */
export function reduceNavigation(
  s: NavCounters,
  from: string | null,
  to: string,
  opts: { dayIndex?: number; aggressive?: boolean; msSinceAd: number },
): { next: NavCounters; show: Extract<AdPlacement, 'nav' | 'nav_churn'> | null } {
  if (from == null || from === to) return { next: s, show: null };   // first route / no real change
  // Flows & utility screens: never count, never interrupt. Breaking the tab run
  // here is what makes "consecutive" mean consecutive.
  if (EXCLUDED.has(from) || EXCLUDED.has(to)) {
    return { next: { ...s, lastWasTabSwitch: false }, show: null };
  }

  const dayIndex = typeof opts.dayIndex === 'number'
    ? opts.dayIndex
    : (opts.aggressive ? AGGRESSIVE_FROM_DAY : 1);
  const policy = navPolicyForDay(dayIndex);
  const isTabSwitch = TABS.has(from) && TABS.has(to);
  const collapsed = isTabSwitch && s.lastWasTabSwitch;   // a consecutive tab run → +1 total
  const next: NavCounters = { ...s, lastWasTabSwitch: isTabSwitch };

  // Day 1 (install day) is gentle: no nav or tab-churn interstitials and no
  // hidden counter buildup.
  if (!policy.churnEnabled && !policy.navEnabled) {
    return { next, show: null };
  }

  if (policy.churnEnabled) next.churnCount = s.churnCount + 1;
  if (policy.navEnabled && !collapsed) next.navCount = s.navCount + 1;

  const churnDue = policy.churnEnabled
    && next.churnCount >= policy.churnSwitches
    && opts.msSinceAd >= policy.churnQuietMs;
  const navDue = policy.navEnabled && next.navCount >= NAV_EVERY;

  // One ad per transition. Churn wins a tie; when both are due, BOTH counters
  // reset so navCount never stays parked ≥ NAV_EVERY.
  if (churnDue) {
    return { next: { ...next, churnCount: 0, navCount: navDue ? 0 : next.navCount }, show: 'nav_churn' };
  }
  if (navDue) {
    // When `nav` fires outside the quiet window an ad actually presents, so
    // reset churnCount too — prevents a stale churnCount=3 from firing again
    // 1 hop later on the 4th switch. Inside the quiet window keep churnCount
    // armed so it can fire once the floor clears.
    return {
      next: { ...next, navCount: 0, churnCount: opts.msSinceAd >= policy.churnQuietMs ? 0 : next.churnCount },
      show: 'nav',
    };
  }
  return { next, show: null };
}

/** Call on every navigation state change with the deepest active route name. */
export function noteNavigation(routeName: string): void {
  const from = lastRoute;
  lastRoute = routeName;
  // Zero nav / churn ads (and zero counter buildup) before the user's very
  // first Amen on Day 1.
  if (!isFirstAmenUnlockedSafe()) return;
  const dayIdx = installDayIndex();
  setAdPacingDayIndex(dayIdx);
  const { next, show } = reduceNavigation(counters, from, routeName, {
    dayIndex: dayIdx,
    aggressive: isAggressive(),
    msSinceAd: msSinceLastInterstitial(),
  });
  counters = next;
  // ads layer still enforces the global floor, the foreground check and remove-ads.
  // This runs inside onStateChange — the START of the native transition. On iOS
  // the interstitial rides the topmost presented controller, and a present asked
  // mid-transition is refused by UIKit (ERROR after show, the ad spent), so the
  // two navigation placements take the same 500 ms settle every other
  // transition-bound placement takes (`showInterstitialAfterNavigation`;
  // immediate on Android, whose interstitial is its own Activity). 2026-09-28.
  if (show) showInterstitialAfterNavigation(show);
}

/**
 * Skip the hot-start interstitial on the NEXT return to the foreground.
 *
 * For excursions the app itself sent her on — today only the store-review
 * handoff. Writing a real Play review takes well over HOTSTART_MIN_BG_MS, so
 * without this the thank-you for doing us the favour is a full-screen ad the
 * instant she comes back. One hop only.
 *
 * This does NOT touch the settled decision that the hot-start interstitial
 * stays; it exempts a single trip that we initiated.
 *
 * Expires on its own: a handoff that never actually left the app would
 * otherwise leave the flag armed and mute a genuine hot start hours later.
 */
const HOTSTART_SUPPRESS_WINDOW_MS = 10 * 60_000;
let hotStartSuppressedUntil = 0;
export function suppressNextHotStart(): void {
  hotStartSuppressedUntil = Date.now() + HOTSTART_SUPPRESS_WINDOW_MS;
}

// ── "Was this background episode caused by our own ad?" ─────────────────────
// On ANDROID an interstitial is its own activity, so SHOWING an ad backgrounds
// the app and CLOSING it foregrounds it again. Without this flag that round
// trip satisfied the hot-start rule whenever the creative ran ≥ the global
// floor: Amen → prayer_end ad (30s creative) → close → 'active' → app_open →
// another 30s creative → close → app_open… — the owner's "three ads in a row
// after night prayer" report (2026-08-14). The chain became reachable when the
// floor dropped 60s → 30s: long night-inventory creatives now outlast it.
//
// The cause is stamped at the START of the episode ('background' arrives while
// the ad is still up), because by the time 'active' fires the CLOSED handler
// has already cleared the visibility flag — checking then would always say no.
// One flag per episode, consumed on 'active'. A user who genuinely leaves
// DURING an ad (home button mid-creative) is also skipped once — the safe
// direction. This does NOT touch the settled decision: a real backgrounding
// (≥15s away, then returning) still monetizes; an ad covering the app is not
// the user leaving.
let bgCausedByAd = false;

// A return that BEGAN on an overlay card (she tapped the daily verse/quiz
// popup on her launcher) must not open with an interstitial — "tapped a
// devotional card, got an ad first" is exactly the Better-Ads "unexpectedly,
// when the user has chosen to do something else" shape, and it would poison
// the one entry path we just asked her to enable. The native side stamps the
// tap to disk BEFORE opening the app, so this check can never race an event.
const OVERLAY_ENTRY_GRACE_MS = 15_000;

// Lazy + guarded, NOT a top-level import: keeps expo-modules-core out of the
// jest import graph (this file's pure functions are unit-tested) and degrades
// to "no overlay tap" on binaries without the native module.
function msSinceOverlayTap(): number {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../../modules/expo-overlay-cards') as { msSinceLastOverlayTap?: () => number };
    return mod.msSinceLastOverlayTap?.() ?? Infinity;
  } catch { return Infinity; }
}

// Lazy + guarded for the same jest-import-graph reason as above.
function isFirstOpenGateActiveSafe(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('./firstOpenAdGate') as { firstOpenGateActive?: () => boolean };
    return mod.firstOpenGateActive?.() ?? false;
  } catch { return false; }
}

// Lazy + guarded for the same jest-import-graph reason as above.
/** The launch overlay's arm of the suppression: consumed the way decideHotStart
 *  consumes it (an ad that would have fired burns the flag). */
function takeHotStartSuppression(): boolean {
  if (hotStartSuppressedUntil <= Date.now()) return false;
  hotStartSuppressedUntil = 0;
  return true;
}

function isLaunchOverlayUpSafe(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../state/promptSurface') as { isLaunchOverlayUp?: () => boolean };
    return mod.isLaunchOverlayUp?.() ?? false;
  } catch { return false; }
}

function isLaunchReplayUpSafe(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('./launchReplay') as { isLaunchReplayUp?: () => boolean };
    return mod.isLaunchReplayUp?.() ?? false;
  } catch { return false; }
}

// Lazy + guarded for the same jest-import-graph reason as above.
function isResumeSplashUpSafe(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../state/promptSurface') as { isResumeSplashUp?: () => boolean };
    return mod.isResumeSplashUp?.() ?? false;
  } catch { return false; }
}

/** PURE: may this foreground-return fire the hot-start interstitial? */
export function shouldFireHotStart(opts: {
  bgAt: number | null;
  now: number;
  suppressedUntil: number;   // store-review excursion window
  adCausedBg: boolean;       // the episode began under our own interstitial
  overlayEntry?: boolean;    // the return began on an overlay-card tap
  minBgMs?: number;          // day-tiered background threshold (60s Day 1, 15s Day 2+)
}): boolean {
  if (opts.adCausedBg) return false;
  if (opts.overlayEntry) return false;
  if (opts.suppressedUntil > opts.now) return false;
  const minBg = opts.minBgMs ?? HOTSTART_MIN_BG_MS;
  return opts.bgAt != null && opts.now - opts.bgAt >= minBg;
}

// The hot-start decision runs ONE BEAT after 'active', not synchronously in
// it (owner 2026-08-17). Reason: a notification tap that routes into the
// prayer flow must suppress this ad, but on a warm return 'active' fires
// BEFORE the notification listeners deliver the tap — a synchronous decision
// would always beat the suppression. 600ms covers the in-memory listener
// delivery; the SLOW path — the AsyncStorage drain of a background PRAY
// action — is not bet on at all: the decision reads the stash itself (below).
// maybeShowInterstitial re-checks foreground at fire time, and a
// re-backgrounding cancels the timer outright. This delays every hot-start ad
// by 600ms and changes nothing else about the settled app_open decision.
const HOTSTART_DECISION_DELAY_MS = 600;
// How long a hot-start opportunity that found nothing cached may wait for the
// fill it just requested (owner 2026-09-16: "the ad on the loading page often
// never opens"). After a long background every cached ad has expired and no
// load ran while the app slept, so the fill lands 1–5 s after 'active'; the
// resume splash covers the first ~2 s of that. Bounded so a slow network never
// pops an ad into the middle of her reading a minute later.
const HOTSTART_FILL_WAIT_MS = 5_000;
let hotStartDecisionTimer: ReturnType<typeof setTimeout> | null = null;

/** The hot-start rule on one episode. Consumes the store-review suppress flag
 *  ONLY when it decided the outcome: the decision fired (flag absent/expired —
 *  clearing is a no-op) or the flag was the one veto. A decision that dies on
 *  its own merits — short flap, ad-caused episode, overlay entry, no episode
 *  at all — must NOT burn a flag armed for an excursion still in flight: an
 *  iOS control-center flap during the ~4s TestFlight fallback URL fetch was
 *  eating the store-review protection (swarm review 2026-08-17). A flag left
 *  armed by a handoff that never leaves still expires on its own
 *  (HOTSTART_SUPPRESS_WINDOW_MS). Shared by the +600ms decision and the
 *  launch replay's request so the two can never disagree. */
function hotStartVerdict(bgAt: number | null, adCaused: boolean): boolean {
  const minBgMs = navPolicyForDay(installDayIndex()).hotStartMinBgMs;
  const base = {
    bgAt, now: Date.now(), adCausedBg: adCaused,
    overlayEntry: msSinceOverlayTap() < OVERLAY_ENTRY_GRACE_MS,
    minBgMs,
  };
  const fire = shouldFireHotStart({ ...base, suppressedUntil: hotStartSuppressedUntil });
  if (fire || shouldFireHotStart({ ...base, suppressedUntil: 0 })) hotStartSuppressedUntil = 0;
  return fire;
}

// The episode decideHotStart handed to the launch replay (services/launchReplay):
// the overlay asks for its ad later, with THESE facts, through requestReplayAd.
let replayEpisode: { bgAt: number | null; adCaused: boolean } | null = null;
let replayEndSub: (() => void) | null = null;

// A replay CANCELLED for a destination she chose (widget / plan / deep-link
// tap — LoadingOverlay's bail-out beat) never asked for its ad. Hand the
// episode back to the classic decision, whose own narrower vetoes decide: a
// prayer-bound tap is still refused by the suppress flag, a plan or widget tap
// keeps the app_open it would have had after a 20-second absence (review
// 2026-09-17). Re-subscribed on every hand-over: one live listener, and a
// test reset of the replay module cannot strand it.
function watchReplayEnd(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('./launchReplay') as { onLaunchReplayEnd?: (fn: (cancelled: boolean) => void) => () => void };
    replayEndSub?.();
    replayEndSub = mod.onLaunchReplayEnd?.((cancelled) => {
      replayEndSub?.();
      replayEndSub = null;
      const ep = replayEpisode;
      replayEpisode = null;
      if (!cancelled || !ep) return;
      void decideHotStart(ep.bgAt, ep.adCaused, true);
    }) ?? null;
  } catch { /* no replay module in this build */ }
}

async function decideHotStart(bgAtSnap: number | null, adCaused: boolean, deferred = false): Promise<void> {
  // The ≥15-min launch replay owns this return's app_open (owner 2026-09-16):
  // the overlay shows it ON its verse scene through requestReplayAd, with this
  // episode's facts. Never fire here as well — one return, one ad. The
  // exemptions are re-applied there, so handing over drops nothing.
  if (isLaunchReplayUpSafe()) { replayEpisode = { bgAt: bgAtSnap, adCaused }; watchReplayEnd(); return; }
  // The >3-min resume cover splash owns the first ~1.9s of a long-away return
  // (swarm review 2026-08-21): firing app_open at +600ms cut the cover moment
  // in half on Android and hid it entirely on iOS. Defer the decision ONE beat
  // past the splash — through the same single-timer slot, so re-backgrounding
  // still cancels it. One deferral only; the splash cannot outlive its
  // watchdog. This delays the ad, never drops it — the settled app_open
  // decision is untouched.
  if (!deferred && isResumeSplashUpSafe()) {
    hotStartDecisionTimer = setTimeout(() => {
      hotStartDecisionTimer = null;
      void decideHotStart(bgAtSnap, adCaused, true);
    }, 1_600);
    return;
  }
  // A stashed notification route means this 'active' is a transition INTO the
  // prayer flow. The drain that will route + arm the suppress flag races this
  // decision on the same AsyncStorage queue, so don't bet on it landing inside
  // the beat (swarm review 2026-08-17) — ask the stash directly. Queue order
  // makes this airtight: either this read still sees the stash (drain slower
  // than us), or the drain already removed it AND armed the flag in the same
  // microtask (routeSlot is synchronous after its removeItem) — which the flag
  // read below then sees. Skipped when no episode exists: nothing could fire.
  // A live first-open loading gate owns the first impression outright — a
  // hot-start ad racing it could legally stack two interstitials back to
  // back (the gate's show bypasses the interval floor; swarm 2026-08-22).
  if (isFirstOpenGateActiveSafe()) return;
  // Never interrupt an active onboarding flow (e.g. magic-link email switch)
  // or fire any hot-start ad before the user's very first Amen on Day 1.
  if (onboardingVisible || !isFirstAmenUnlockedSafe()) return;
  // Never blast a full-screen ad over an active Night Sanctuary sleep timer.
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ns = require('./narrationState') as { isNightSleepPlaying?: () => boolean };
    if (ns.isNightSleepPlaying?.()) return;
  } catch { /* ignore */ }
  if (bgAtSnap != null && (await peekPendingRoute()) != null) return;

  // NO day gate (owner 2026-08-08): a hot start monetizes from day 0. The
  // interval floor, the foreground check and the remove-ads flag all still
  // apply inside maybeShowInterstitial, and a first-open session can't reach
  // here at all — bgAt is only set once the app has actually backgrounded.
  if (hotStartVerdict(bgAtSnap, adCaused)) {
    maybeShowInterstitial('app_open', { waitForFillMs: HOTSTART_FILL_WAIT_MS });
  }
}

// ── The launch replay's ad (owner 2026-09-16) ────────────────────────────────
// How long the replay's opportunity waits for the fill adsOnForeground()
// requested at 'active'. The overlay asks ~2.75 s after 'active' (brand card
// 2 s + the verse scene's rise); 4 s (2.5 s until 2026-09-24) reaches ~7.35 s
// after 'active' with the slack — inside the verse scene's own 4.4 s dwell,
// so a no-inventory return leaves the loading screen no later than a cold
// start would, and a fill that lands late on a slow morning still shows.
export const REPLAY_FILL_WAIT_MS = 4_000;
// A fill that lands at the very end of the window still needs a beat to
// present before the visibility flag flips.
const REPLAY_SHOW_SLACK_MS = 600;

/**
 * LoadingOverlay (mode='resume'), once its verse scene is on screen: show the
 * hot-start interstitial ON the loading screen. Same vetoes as decideHotStart
 * — the notification stash, the overlay-card grace, the store-review
 * suppression — applied to the episode decideHotStart handed over. Resolves
 * 'shown' the moment an interstitial presents and 'skipped' when nothing did
 * inside the window; the overlay waits for the close itself.
 */
export async function requestReplayAd(): Promise<'shown' | 'skipped'> {
  const ep = replayEpisode;
  replayEpisode = null;
  if (!ep || !isLaunchReplayUpSafe() || isAdFreeSafe() || !isFirstAmenUnlockedSafe()) return 'skipped';
  if (await peekPendingRoute()) return 'skipped';
  if (!hotStartVerdict(ep.bgAt, ep.adCaused) || isInterstitialVisible()) return 'skipped';
  return new Promise(resolve => {
    let done = false;
    let off: () => void = () => {};
    let tm: ReturnType<typeof setTimeout> | null = null;
    const finish = (r: 'shown' | 'skipped') => {
      if (done) return;
      done = true;
      off();
      if (tm) clearTimeout(tm);
      resolve(r);
    };
    off = onInterstitialVisibility(v => { if (v) finish('shown'); });
    tm = setTimeout(() => finish('skipped'), REPLAY_FILL_WAIT_MS + REPLAY_SHOW_SLACK_MS);
    maybeShowInterstitial('app_open', { waitForFillMs: REPLAY_FILL_WAIT_MS });
    // The simple path and the engine present synchronously when a fill is
    // already cached — the flag is up before the subscription could see a flip.
    if (isInterstitialVisible()) finish('shown');
  });
}

// ── The cold start's ad (owner 2026-09-24) ──────────────────────────────────
// "The loading screen enters the app and no ad played." The ≥15-min replay
// showed one; a process the OS had killed came back as a COLD start, which
// had no ad at all. Now the launch overlay (mode='launch', returning users
// only — onboarding done, no first-open gate) asks on its verse scene exactly
// as the replay does. Two differences: GMA is still initialising on a cold
// start (App.tsx defers initAds 2.5 s past the launch burst), so the request
// first waits for `adsInitialized()`; and there is no episode to veto — the
// vetoes are a prayer reminder she tapped (the stash still pending, or
// DeepLinkHandler already routed into PrayerFlow and armed the hot-start
// suppression — either way the ad waits for prayer_end), an interstitial
// already up, ad-free (no point holding the verse for the window), and the
// overlay itself having left: the request must never present over the home
// screen after the 11 s cap faded the loading screen (review 2026-09-24).
// The window matches the verse scene's dwell, so a no-fill launch is not one
// beat longer.
export const LAUNCH_FILL_WAIT_MS = 4_000;
const LAUNCH_INIT_POLL_MS = 250;
let launchAdAsked = false;

export async function requestLaunchAd(): Promise<'shown' | 'skipped'> {
  if (launchAdAsked) return 'skipped';
  launchAdAsked = true;
  if (isAdFreeSafe() || !isFirstAmenUnlockedSafe() || isFirstOpenGateActiveSafe() || isInterstitialVisible()) return 'skipped';
  if (await peekPendingRoute()) return 'skipped';
  // Read AFTER the stash: DeepLinkHandler's drain removes the stash and arms
  // the flag in the same microtask, and its removeItem is ahead of our peek
  // on the AsyncStorage queue.
  if (takeHotStartSuppression()) return 'skipped';
  const until = Date.now() + LAUNCH_FILL_WAIT_MS;
  return new Promise(resolve => {
    let done = false;
    let off: () => void = () => {};
    let tm: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setTimeout> | null = null;
    const finish = (r: 'shown' | 'skipped') => {
      if (done) return;
      done = true;
      off();
      if (tm) clearTimeout(tm);
      if (poll) clearTimeout(poll);
      resolve(r);
    };
    off = onInterstitialVisibility(v => { if (v) finish('shown'); });
    tm = setTimeout(() => finish('skipped'), LAUNCH_FILL_WAIT_MS + REPLAY_SHOW_SLACK_MS);
    const ask = () => {
      if (done) return;
      if (!adsInitialized()) {
        // Still initialising: try again shortly, as long as the window lasts.
        if (Date.now() < until) poll = setTimeout(ask, LAUNCH_INIT_POLL_MS);
        return;
      }
      if (AppState.currentState !== 'active' || !isLaunchOverlayUpSafe()) { finish('skipped'); return; }
      // A body-tap launch routes once notifee answers — possibly during the
      // init wait above — so the flag is read again at ask time.
      if (takeHotStartSuppression()) { finish('skipped'); return; }
      maybeShowInterstitial('cold_start', { waitForFillMs: Math.max(0, until - Date.now()) });
      // A cached fill presents synchronously — the flag is up before the
      // subscription could see it flip.
      if (isInterstitialVisible()) finish('shown');
    };
    ask();
  });
}

export function __resetLaunchAdForTest(): void { launchAdAsked = false; }

function onAppState(next: AppStateStatus): void {
  if (next === 'background' || next === 'inactive') {
    if (isInterstitialVisible()) bgCausedByAd = true;
    bgAt = Date.now();
    // No longer foreground — a pending decision must not fire into this.
    if (hotStartDecisionTimer) { clearTimeout(hotStartDecisionTimer); hotStartDecisionTimer = null; }
    return;
  }
  if (next === 'active') {
    setAdPacingDayIndex(installDayIndex());
    // First thing on every return: evict what AdMob would refuse to show and
    // request replacements, so the decision 0.6–2.2 s below finds a fill —
    // or, failing that, one lands inside its wait window.
    try { adsOnForeground(); } catch { /* never let the ad layer break resume */ }
    const adCaused = bgCausedByAd;
    bgCausedByAd = false;                            // consumed either way
    const bgAtSnap = bgAt;
    bgAt = null;
    if (hotStartDecisionTimer) clearTimeout(hotStartDecisionTimer);
    hotStartDecisionTimer = setTimeout(() => {
      hotStartDecisionTimer = null;
      // If the app re-backgrounds during the awaits inside, the foreground
      // check in maybeShowInterstitial is the backstop; snapshots keep the
      // decision pinned to ITS episode either way.
      void decideHotStart(bgAtSnap, adCaused);
    }, HOTSTART_DECISION_DELAY_MS);
  }
}
