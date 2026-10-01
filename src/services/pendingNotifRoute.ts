import AsyncStorage from '@react-native-async-storage/async-storage';

// The notification tap stashed by index.ts's notifee background handler (body
// tap or PRAY action while the app is killed/backgrounded) and drained by
// DeepLinkHandler on the next foreground. Only prayer-bound slots are ever
// stashed, so "a stash exists" means "this resume is routing into the prayer
// flow". Lives here — not in DeepLinkHandler — because the ad layer must ask
// that question without importing a navigation component.
export const PENDING_ROUTE_KEY = 'notif:pendingRoute';

/** How long a stash stays valid. The tap that wrote it launches or foregrounds
 *  the app within seconds; anything older is a stash nobody drained (she
 *  swiped the launching app away before the navigator mounted) and would
 *  otherwise route a plain cold open days later into PrayerFlow — and skip
 *  that open's launch ad and ritual (2026-09-24 review). */
export const PENDING_ROUTE_MAX_AGE_MS = 2 * 60_000;

export interface PendingRoute { slot: string; at: number; fire?: string }

/** The stash when it is fresh, else null: missing, corrupt, older than
 *  PENDING_ROUTE_MAX_AGE_MS, from the future (a clock set back), or written
 *  by a build that stamped no `at`. Pure. */
export function parsePendingRoute(raw: string | null, now: number = Date.now()): PendingRoute | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<PendingRoute> | null;
    if (!p || typeof p.slot !== 'string' || typeof p.at !== 'number') return null;
    const age = now - p.at;
    if (age < 0 || age > PENDING_ROUTE_MAX_AGE_MS) return null;
    return typeof p.fire === 'string' ? { slot: p.slot, at: p.at, fire: p.fire } : { slot: p.slot, at: p.at };
  } catch { return null; }
}

/** The fresh stash's raw payload, or null. A stale one is removed on sight so
 *  no later reader (the ad layer, the resume ritual, the navigator) trips
 *  over it. Never throws. */
export async function peekPendingRoute(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_ROUTE_KEY);
    if (!raw) return null;
    if (parsePendingRoute(raw)) return raw;
    await AsyncStorage.removeItem(PENDING_ROUTE_KEY);
    return null;
  } catch { return null; }
}
