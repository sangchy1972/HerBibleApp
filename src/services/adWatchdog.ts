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
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onInterstitialVisibility } from './interstitialVisibility';
import { logEvent, recordError, stampCrashKey } from './firebase';

const KEY = 'ads:interstitialUp:v1';
let installed = false;

/** Subscribe once; call before the first ad can show (initAds does). */
export function installAdWatchdog(): void {
  if (installed) return;
  installed = true;
  onInterstitialVisibility((up, placement) => {
    if (up) {
      AsyncStorage.setItem(KEY, JSON.stringify({ placement: placement ?? 'unknown', at: Date.now() })).catch(() => {});
      stampCrashKey('ad_up', placement ?? 'unknown');
    } else {
      AsyncStorage.removeItem(KEY).catch(() => {});
      stampCrashKey('ad_up', '0');
    }
  });
}

/** At launch, BEFORE any ad can show. Returns what it found, for tests. */
export async function checkAdDeathOnLaunch(): Promise<{ placement: string; ageS: number } | null> {
  let raw: string | null = null;
  try { raw = await AsyncStorage.getItem(KEY); } catch { return null; }
  if (!raw) return null;
  AsyncStorage.removeItem(KEY).catch(() => {});
  let rec: { placement?: unknown; at?: unknown } = {};
  try { rec = JSON.parse(raw) as { placement?: unknown; at?: unknown }; } catch { rec = {}; }
  const placement = typeof rec.placement === 'string' ? rec.placement : 'unknown';
  const ageS = typeof rec.at === 'number' ? Math.max(0, Math.round((Date.now() - rec.at) / 1000)) : -1;
  logEvent('ad_show_died', { placement, age_s: ageS, platform: Platform.OS });
  recordError(new Error(`process ended while an interstitial was on screen (${placement}, ${ageS}s after it presented)`), 'adWatchdog');
  return { placement, ageS };
}

export function __resetAdWatchdogForTest(): void { installed = false; }
