// ─────────────────────────────────────────────────────────────────────────────
// The long-away launch replay (owner 2026-09-16).
//
// "When she has not looked at the app for 15 minutes, coming back starts from
// the very first loading screen again — and that loading screen must show an
// ad." The replay IS the cold-start LoadingOverlay, remounted by App.tsx in
// mode='resume': the same brand card → verse scene, but it blocks touches, the
// hot-start interstitial (app_open) is shown ON the verse scene, and the
// overlay only leaves once that ad has closed (adFrequency.requestReplayAd).
// The point: the ad meets her at the door, before she is in the middle of
// anything — more exposure without an interruption.
//
// This module is the single decision point: one AppState listener, one pure
// rule, one flag every other party reads —
//   • App.tsx registers the handler that remounts the overlay,
//   • adFrequency's hot-start decision hands its app_open opportunity to the
//     replay while the flag is up (one return, one ad — never two),
//   • ResumeRitualHost skips its ~1.9 s cover splash for these returns (3–15
//     min keeps the cover exactly as before) and queues the reminders pitch
//     after the replay instead.
//
// What does NOT replay — the same exemptions the hot-start ad and the cover
// splash apply: an episode our own interstitial caused (the ad activity
// backgrounds the app on Android), an overlay-card entry (she tapped a
// devotional card; the content she asked for must not hide behind a loading
// screen), a return while the cold-start overlay (or a replay) is still up,
// and a return INTO a listening session (Bible narration kept playing while
// the phone was locked — she never left; review 2026-09-17). A notification /
// deep-link tap is delivered AFTER 'active', so it cannot
// be known here: the overlay itself bails out one beat later, reading the same
// two signals the cover splash does (LoadingOverlay's REPLAY_BAIL_BEAT_MS).
// ─────────────────────────────────────────────────────────────────────────────
import { AppState, type AppStateStatus } from 'react-native';
import { isInterstitialVisible } from './interstitialVisibility';
import { isNarrationPlaying, isNightSleepPlaying } from './narrationState';
import { isLaunchOverlayUp } from '../state/promptSurface';

export const REPLAY_AWAY_MS = 15 * 60_000;
// Same grace the ad veto and the cover splash give an overlay-card entry.
const OVERLAY_ENTRY_GRACE_MS = 15_000;

/** PURE: does this foreground-return replay the launch loading screen? */
export function shouldReplayLaunch(opts: {
  bgAt: number | null;     // when the episode began; null = no episode (cold start)
  now: number;
  adCausedBg: boolean;     // the episode began under our own interstitial
  overlayEntry: boolean;   // the return began on an overlay-card tap
  launchUp: boolean;       // the cold-start overlay (or a replay) is still up
  listening?: boolean;     // Bible narration is playing — she never really left
}): boolean {
  if (opts.adCausedBg || opts.overlayEntry || opts.launchUp || opts.listening) return false;
  return opts.bgAt != null && opts.now - opts.bgAt >= REPLAY_AWAY_MS;
}

// Lazy + guarded, NOT a top-level import (same reason as adFrequency): keeps
// expo-modules-core out of the jest import graph and degrades to "no overlay
// tap" on binaries without the native module.
function msSinceOverlayTap(): number {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('../../modules/expo-overlay-cards') as { msSinceLastOverlayTap?: () => number };
    return mod.msSinceLastOverlayTap?.() ?? Infinity;
  } catch { return Infinity; }
}

let up = false;
let lastAwayMs = 0;
let handler: (() => void) | null = null;
const endSubs = new Set<(cancelled: boolean) => void>();
let bgAt: number | null = null;
let adCaused = false;
let sub: { remove: () => void } | null = null;

export function isLaunchReplayUp(): boolean { return up; }
/** How long the return that started the current/last replay had been away. */
export function lastReplayAwayMs(): number { return lastAwayMs; }

/** App.tsx: what to do when a replay begins (remount the overlay in resume mode). */
export function setLaunchReplayHandler(fn: (() => void) | null): void { handler = fn; }

/** Fires once per replay when it ends — `cancelled` when the overlay bailed
 *  out for a destination she chose (notification / deep-link tap). */
export function onLaunchReplayEnd(fn: (cancelled: boolean) => void): () => void {
  endSubs.add(fn);
  return () => { endSubs.delete(fn); };
}

/** The overlay reports the replay over (its fade began, it bailed out, or it
 *  unmounted). Idempotent — every path may call it. */
export function launchReplayEnded(cancelled = false): void {
  if (!up) return;
  up = false;
  endSubs.forEach(fn => { try { fn(cancelled); } catch { /* never propagate */ } });
}

function onAppState(next: AppStateStatus): void {
  if (next === 'background' || next === 'inactive') {
    if (isInterstitialVisible()) adCaused = true;
    // 'inactive' precedes 'background' — keep the FIRST timestamp.
    if (bgAt == null) bgAt = Date.now();
    return;
  }
  if (next !== 'active') return;
  const snap = bgAt;
  const wasAdCaused = adCaused;
  bgAt = null;
  adCaused = false;
  // No handler means nobody can show the overlay — never raise a flag that
  // nothing will lower (adFrequency would then hand every hot-start ad to a
  // replay that does not exist).
  if (up || handler == null) return;
  const now = Date.now();
  const replay = shouldReplayLaunch({
    bgAt: snap, now, adCausedBg: wasAdCaused,
    overlayEntry: msSinceOverlayTap() < OVERLAY_ENTRY_GRACE_MS,
    launchUp: isLaunchOverlayUp(),
    listening: isNarrationPlaying() || isNightSleepPlaying(),
  });
  if (!replay) return;
  up = true;
  lastAwayMs = snap == null ? 0 : now - snap;
  handler();
}

/** Idempotent; App.tsx calls it once the handler is registered. */
export function installLaunchReplay(): void {
  if (sub == null) sub = AppState.addEventListener('change', onAppState);
}

export function __resetLaunchReplayForTest(): void {
  up = false; lastAwayMs = 0; handler = null; endSubs.clear(); bgAt = null; adCaused = false;
  sub?.remove(); sub = null;
}
