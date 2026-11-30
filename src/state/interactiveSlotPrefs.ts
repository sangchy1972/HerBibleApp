// Persisted preference for the daily interactive notification & Android overlay
// card slot (v1.8.0 A2): defaults to 'memory' (Scripture Memory), toggleable
// to 'quiz' (Bible Quiz) from NotificationsScreen or OverlayCardsSheet.
//
// Mirrors overlayCardsPrefs.ts: module-level store + useSyncExternalStore so
// NotificationsContext, NotificationsScreen, OverlayCardsSync, and
// OverlayCardsSheet stay synchronously aligned without an extra provider.
import AsyncStorage from '@react-native-async-storage/async-storage';

export type InteractiveSlotMode = 'memory' | 'quiz';

export const INTERACTIVE_SLOT_KEY = 'interactiveSlot:mode:v1';

let mode: InteractiveSlotMode = 'memory';
let hydrated = false;
const listeners = new Set<() => void>();
const emit = () => { for (const fn of listeners) fn(); };

export function getInteractiveSlotMode(): InteractiveSlotMode { return mode; }
export function isInteractiveSlotHydrated(): boolean { return hydrated; }

export function subscribeInteractiveSlotMode(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export async function hydrateInteractiveSlotMode(): Promise<InteractiveSlotMode> {
  // Always re-read storage so cloud restore / account switch remounts pick up
  // the restored preference without waiting for a full process restart.
  try {
    const v = await AsyncStorage.getItem(INTERACTIVE_SLOT_KEY);
    if (v === 'quiz' || v === 'memory') mode = v;
    else mode = 'memory';
  } catch { /* keep current value */ }
  hydrated = true;
  emit();
  return mode;
}

export function setInteractiveSlotMode(next: InteractiveSlotMode): void {
  hydrated = true;
  if (mode === next) return;
  mode = next;
  emit();
  AsyncStorage.setItem(INTERACTIVE_SLOT_KEY, next).catch(() => {});
}
