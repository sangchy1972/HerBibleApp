// "Did any reminder actually reach the phone?" — the one signal that tells a
// correctly wired schedule apart from one an OEM battery saver is silently
// eating (owner 2026-09-23: "开机根本看不到提醒"). Notifee's DELIVERED event
// fires for every posted notification, app alive or headless; both handlers
// (index.ts) stamp here, and the Notifications screen reads the age.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'notif:lastDeliveredAt:v1';
/** A schedule of 19 a day that has been silent this long is being blocked. */
export const STALE_AFTER_HOURS = 30;

export async function stampDelivered(now: number = Date.now()): Promise<void> {
  try { await AsyncStorage.setItem(KEY, String(now)); } catch { /* diagnostics never throw */ }
}

/** Hours since the last delivery, or null when nothing was ever stamped (a
 *  fresh install or the first run of this build — not a verdict). */
export async function hoursSinceDelivered(now: number = Date.now()): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const t = Number(raw);
    if (!raw || !Number.isFinite(t) || t <= 0) return null;
    return Math.max(0, (now - t) / 3_600_000);
  } catch { return null; }
}

export function isStale(hours: number | null): boolean {
  return hours != null && hours >= STALE_AFTER_HOURS;
}
