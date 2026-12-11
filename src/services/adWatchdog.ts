// "Did the last process die while an interstitial was on screen?"
//
// Owner report 2026-09-17 (iOS, Europe): ads that "crash the app before they
// finish". Crashlytics shows 100% crash-free sessions on 1.6.2 (32) for the
// last 90 days — so whatever kills the app during an ad is invisible to it:
// on iOS a memory (jetsam) or watchdog termination is never reported as a
// crash. This makes those deaths countable: a stamp goes to disk the moment an
// interstitial presents (any of the three show paths, through the shared
// visibility flag) and is removed when it closes; a stamp still on disk at
// the next launch means the process ended with an ad up. That is logged as
// `ad_show_died` (placement, seconds since it presented, platform) and as a
// Crashlytics non-fatal, and `ad_up` rides every real crash report as a
// custom key. Force-quits during an ad count too — the age tells them apart.
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onInterstitialVisibility } from './interstitialVisibility';
import { logEvent, recordError, stampCrashKey } from './firebase';

const KEY = 'ads:interstitialUp:v1';
// Maximum age (seconds) for an un-backgrounded ad stamp to be reported as a
// Crashlytics non-fatal. Stamps older than 60s or stamped as backgrounded are
// ordinary OS background evictions / user swipe-aways, not mid-ad crashes.
const MAX_FOREGROUND_CRASH_AGE_S = 60;

let installed = false;
let currentStamp: { placement: string; at: number; backgrounded?: boolean } | null = null;
let appStateSub: { remove?: () => void } | null = null;
// Serialize AsyncStorage writes/removes so a rapid true→false flip (e.g. a
// refused show() rejecting in the same tick) never lets an earlier slow
// setItem finish AFTER removeItem and strand a ghost stamp until next launch.
let ioQueue: Promise<void> = Promise.resolve();
function enqueueIo<T>(fn: () => Promise<T>): Promise<T> {
  const next = ioQueue.then(fn, fn);
  ioQueue = next.then(() => undefined, () => undefined);
  return next;
}

/** Subscribe once; call before the first ad can show (initAds does). */
export function installAdWatchdog(): void {
  if (installed) return;
  installed = true;
  onInterstitialVisibility((up, placement) => {
    if (up) {
      const stamp = { placement: placement ?? 'unknown', at: Date.now() };
      currentStamp = stamp;
      void enqueueIo(() => AsyncStorage.setItem(KEY, JSON.stringify(stamp)).catch(() => {}));
      stampCrashKey('ad_up', stamp.placement);
    } else {
      currentStamp = null;
      void enqueueIo(() => AsyncStorage.removeItem(KEY).catch(() => {}));
      stampCrashKey('ad_up', '0');
    }
  });
  if (!appStateSub && typeof AppState?.addEventListener === 'function') {
    appStateSub = AppState.addEventListener('change', (state: string) => {
      // Only mark backgrounded on 'background' (on iOS an interstitial can
      // briefly touch 'inactive' during UIKit presentation; 'background' means
      // the user pressed Home / locked the device / switched apps).
      if (state === 'background' && currentStamp && !currentStamp.backgrounded) {
        const updated = { ...currentStamp, backgrounded: true };
        currentStamp = updated;
        void enqueueIo(() => AsyncStorage.setItem(KEY, JSON.stringify(updated)).catch(() => {}));
      }
    });
  }
}

/** At launch, BEFORE any ad can show. Returns what it found, for tests. */
export async function checkAdDeathOnLaunch(): Promise<{ placement: string; ageS: number } | null> {
  const raw = await enqueueIo(async () => {
    let val: string | null = null;
    try { val = await AsyncStorage.getItem(KEY); } catch { return null; }
    if (val != null) {
      try { await AsyncStorage.removeItem(KEY); } catch {}
    }
    return val;
  });
  if (!raw) return null;
  let rec: { placement?: unknown; at?: unknown; backgrounded?: unknown } = {};
  try { rec = JSON.parse(raw) as { placement?: unknown; at?: unknown; backgrounded?: unknown }; } catch { rec = {}; }
  const placement = typeof rec.placement === 'string' ? rec.placement : 'unknown';
  const ageS = typeof rec.at === 'number' ? Math.max(0, Math.round((Date.now() - rec.at) / 1000)) : -1;
  const backgrounded = rec.backgrounded === true;
  logEvent('ad_show_died', { placement, age_s: ageS, backgrounded: backgrounded ? 1 : 0, platform: Platform.OS });
  if (!backgrounded && (ageS < 0 || ageS <= MAX_FOREGROUND_CRASH_AGE_S)) {
    // Keep a static error message per placement so Crashlytics groups cleanly
    // instead of splitting by dynamic `ageS` seconds.
    recordError(
      new Error(`process ended while an interstitial was on screen (${placement})`),
      `adWatchdog: ${placement}, age=${ageS}s`,
    );
  }
  return { placement, ageS };
}

export function __resetAdWatchdogForTest(): void {
  installed = false;
  currentStamp = null;
  appStateSub?.remove?.();
  appStateSub = null;
  ioQueue = Promise.resolve();
}
