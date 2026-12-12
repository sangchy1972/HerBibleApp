// Resolves a day's cached verse-background image to a local file:// uri so the
// Notifee big-picture notifications can show the same rotating daily photo the
// prayer screens use — reliably, even when the app is killed and a scheduled
// trigger fires offline (a bundled asset is the fallback, never a bare CDN URL
// that might not download in time).
//
// This uses PrayerBackgroundsContext's disk-cache layout + sequential daily
// pick — the SAME constant and picker, imported from backgroundPick.ts — so we
// point at the very file that context already downloaded: no second download,
// no drift (a hand-copied folder name drifted once and every rich reminder fell
// back to the bundled photo). Kept dependency-light (no React) so schedulers can await
// it off the UI thread.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import { pickSequential, IMG_CACHE_SUBDIR } from './backgroundPick';

export type BgSlot = 'morning' | 'evening';

// Must match PrayerBackgroundsContext.STORAGE_KEY.
const MANIFEST_KEY = 'prayer-bg:manifest:v1';

interface Manifest {
  version: number;
  base_url: string;
  images: { morning: string[]; evening: string[] };
}

// Local YYYY-MM-DD of a Date.
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The cached file for a slot on a day, or null when that day's pick has not
// landed on disk (the context keeps today's and tomorrow's — nothing else).
function cachedFileUri(m: Manifest, slot: BgSlot, day: string): string | null {
  const list = (m?.images?.[slot] ?? []).filter((name) => !name.startsWith('art-'));
  const fn = pickSequential(list, day);
  if (!fn) return null;
  const f = new File(Paths.cache, IMG_CACHE_SUBDIR, slot, fn);
  return f.exists ? f.uri : null;
}

/**
 * The cached background for a slot on `forDate` (default today) as a `file://`
 * uri, or null if the manifest isn't cached yet or the file hasn't landed on
 * disk. Callers fall back to a bundled asset when this returns null.
 *
 * `forDate` is the trigger's next occurrence (2026-09-24 review): a reminder
 * armed tonight for tomorrow morning must carry tomorrow's photo — the one the
 * prayer screen will show under it — not today's. PrayerBackgroundsContext
 * pre-caches tomorrow's pick, so it is normally on disk; when it is not (a day
 * offline), today's cached photo stands in — a day-stale photo still beats the
 * bundled frame.
 */
export async function todayBgPictureUri(slot: BgSlot, forDate: Date = new Date()): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(MANIFEST_KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as Manifest;
    const today = ymd(new Date());
    const day = ymd(forDate);
    return cachedFileUri(m, slot, day) ?? (day !== today ? cachedFileUri(m, slot, today) : null);
  } catch {
    return null;
  }
}
