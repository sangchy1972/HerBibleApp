import AsyncStorage from '@react-native-async-storage/async-storage';

// Pure Her Bible Premium entitlement & 24h "Taste of Premium" state machine.
//
// Single source of truth for:
//   • Real IAP entitlement (`isPaid`, from services/ads.ts + services/iap.ts)
//   • Earned 24h Taste of Premium pass (awarded once after reaching a 7-day
//     prayer streak so engaged free users experience ad-free & Premium perks
//     before seeing an upgrade pitch)
//   • Monthly Grace Reconnect allowance for Premium members (2 instant streak
//     restores per calendar month)

export const TASTE_DURATION_MS = 24 * 60 * 60 * 1000;
export const TASTE_REQUIRED_STREAK = 7;
export const PREMIUM_GRACE_PER_MONTH = 2;

const STORAGE_KEY = 'premium:state:v1';

export interface PremiumPersisted {
  /** Timestamp (ms) when the 24h Taste Pass was claimed (0 = never). */
  tasteClaimedAt: number;
  /** Timestamp (ms) when the 24h Taste Pass expires (0 = none). */
  tasteExpiresAt: number;
  /** True once the post-expiry gentle upgrade card has been dismissed/shown. */
  tasteExpiredPromptDone: boolean;
  /** Calendar month key ("YYYY-MM") for monthly Grace Reconnect quota. */
  graceMonth: string;
  /** Number of Premium instant Grace Reconnects used in `graceMonth`. */
  graceUsedCount: number;
}

export const EMPTY_PREMIUM: PremiumPersisted = {
  tasteClaimedAt: 0,
  tasteExpiresAt: 0,
  tasteExpiredPromptDone: false,
  graceMonth: '',
  graceUsedCount: 0,
};

export function monthKeyOf(now: number = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function sanitizePremiumState(raw: unknown): PremiumPersisted {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<PremiumPersisted>;
  return {
    tasteClaimedAt: typeof p.tasteClaimedAt === 'number' && Number.isFinite(p.tasteClaimedAt) && p.tasteClaimedAt > 0 ? p.tasteClaimedAt : 0,
    tasteExpiresAt: typeof p.tasteExpiresAt === 'number' && Number.isFinite(p.tasteExpiresAt) && p.tasteExpiresAt > 0 ? p.tasteExpiresAt : 0,
    tasteExpiredPromptDone: p.tasteExpiredPromptDone === true,
    graceMonth: typeof p.graceMonth === 'string' ? p.graceMonth : '',
    graceUsedCount: typeof p.graceUsedCount === 'number' && p.graceUsedCount >= 0 ? Math.floor(p.graceUsedCount) : 0,
  };
}

export function isTastePassActive(state: PremiumPersisted, now: number = Date.now()): boolean {
  return state.tasteExpiresAt > now;
}

export function tastePassRemainingMs(state: PremiumPersisted, now: number = Date.now()): number {
  return Math.max(0, state.tasteExpiresAt - now);
}

/** True when a non-paid user has reached the 7-day streak and hasn't claimed yet. */
export function canClaimTastePass(
  state: PremiumPersisted,
  streak: number,
  isPaid: boolean,
  now: number = Date.now(),
): boolean {
  if (isPaid) return false;
  if (state.tasteClaimedAt > 0) return false;
  if (isTastePassActive(state, now)) return false;
  return streak >= TASTE_REQUIRED_STREAK;
}

export function applyClaimTastePass(state: PremiumPersisted, now: number = Date.now()): PremiumPersisted {
  return {
    ...state,
    tasteClaimedAt: now,
    tasteExpiresAt: now + TASTE_DURATION_MS,
    tasteExpiredPromptDone: false,
  };
}

/** True once the 24h pass has ended for a still-unpaid user and hasn't been acknowledged. */
export function shouldShowTasteExpiredPrompt(
  state: PremiumPersisted,
  isPaid: boolean,
  now: number = Date.now(),
): boolean {
  if (isPaid) return false;
  if (state.tasteClaimedAt <= 0 || state.tasteExpiresAt <= 0) return false;
  if (state.tasteExpiredPromptDone) return false;
  return now >= state.tasteExpiresAt;
}

export function markTasteExpiredPromptDone(state: PremiumPersisted): PremiumPersisted {
  return { ...state, tasteExpiredPromptDone: true };
}

/** Canonical Premium entitlement check across the entire app. */
export function hasPremiumAccess(
  isPaid: boolean,
  state: PremiumPersisted,
  now: number = Date.now(),
): boolean {
  return isPaid || isTastePassActive(state, now);
}

/** How many instant Grace Reconnects remain for a Premium user this month. */
export function remainingGraceRestores(
  state: PremiumPersisted,
  isPremium: boolean,
  now: number = Date.now(),
): number {
  if (!isPremium) return 0;
  const cur = monthKeyOf(now);
  const used = state.graceMonth === cur ? state.graceUsedCount : 0;
  return Math.max(0, PREMIUM_GRACE_PER_MONTH - used);
}

export function applyUseGraceRestore(state: PremiumPersisted, now: number = Date.now()): PremiumPersisted {
  const cur = monthKeyOf(now);
  const used = state.graceMonth === cur ? state.graceUsedCount : 0;
  return { ...state, graceMonth: cur, graceUsedCount: used + 1 };
}

export async function loadPremiumState(): Promise<PremiumPersisted> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PREMIUM;
    return sanitizePremiumState(JSON.parse(raw));
  } catch {
    return EMPTY_PREMIUM;
  }
}

export async function savePremiumState(state: PremiumPersisted): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch { /* non-critical */ }
}
