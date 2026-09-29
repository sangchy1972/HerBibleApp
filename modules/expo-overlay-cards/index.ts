// JS wrapper for ExpoOverlayCards — the daily "big card over the launcher"
// popups (verse card + quiz card), drawn as SYSTEM_ALERT_WINDOW overlays by a
// cold AlarmManager → BroadcastReceiver path, so they work with the app dead.
//
// requireOptionalNativeModule, like expo-pin-widget / expo-settings-coach: this
// must NEVER throw in a binary compiled before the module existed (any current
// dev client). Every function then reports "can't", and the feature simply
// stays invisible until the next native build.
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

const Native = requireOptionalNativeModule('ExpoOverlayCards');

/** One scheduled overlay card. All strings arrive pre-localized. */
export interface OverlayCardPayload {
  slot: 'morning' | 'evening' | 'quiz' | 'sleep' | 'plan';
  hour: number;
  minute: number;
  kind: 'verse' | 'quiz' | 'reflect' | 'plan';
  deepLink: string;
  // verse:
  verseText?: string;
  verseRef?: string;
  ctaLabel?: string;
  /** Absolute local file path (no file:// prefix). Empty → gradient fallback. */
  imagePath?: string;
  // quiz + reflect (badge doubles as the reflect card's title):
  badge?: string;
  question?: string;
  options?: string[];
  // reflect: destinations for the two answer pills (both open the app).
  linkYes?: string;
  linkNo?: string;
}

export function overlayCardsSupported(): boolean {
  return Platform.OS === 'android' && Native != null;
}

/** Has she granted "Appear on top"? The gate for the entire feature. */
export function canDrawOverlays(): boolean {
  try { return Native?.canDrawOverlays?.() ?? false; } catch { return false; }
}

/** Our row on the system's "Appear on top" page. False if the OEM hides it. */
export function openOverlaySettings(): boolean {
  try { return Native?.openOverlaySettings?.() ?? false; } catch { return false; }
}

/** Persist content + (re)arm the daily alarms. Idempotent; call on every sync. */
export function configureOverlayCards(
  appName: string,
  cards: OverlayCardPayload[],
  // Localized copy for the unlock-listener foreground service's persistent
  // notification — the native side has no i18n of its own.
  service?: { title: string; body: string },
  // Prayer-completion stamps (today's ymd when done): the rotation stops the
  // morning/evening verse cards once that prayer is complete.
  state?: { prayedAmYmd?: string; prayedPmYmd?: string },
): boolean {
  try {
    return Native?.configure?.(JSON.stringify({
      appName,
      serviceTitle: service?.title ?? '',
      serviceText: service?.body ?? '',
      prayedAmYmd: state?.prayedAmYmd ?? '',
      prayedPmYmd: state?.prayedPmYmd ?? '',
      cards,
    })) ?? false;
  } catch { return false; }
}

/** Restarts the native mount-race guard made since the last call (Android
 *  only — see android/.../MountRaceGuard.kt). Read once at boot and reported
 *  to analytics by services/crashDiagnostics. */
export function takeMountRaceRecoveries(): number {
  try {
    const n = Native?.takeMountRaceRecoveries?.();
    return typeof n === 'number' && Number.isFinite(n) ? n : 0;
  } catch { return 0; }
}

/** Tear down schedule + content (feature toggled off). */
export function cancelOverlayCards(): boolean {
  try { return Native?.cancelAll?.() ?? false; } catch { return false; }
}

/** Restart the unlock-listener service if it is down (idempotent). Called from
 *  the Notifee background handler when a reminder is delivered with the app
 *  dead — one more heartbeat against OEM kills. */
export function ensureOverlayService(): boolean {
  try { return Native?.ensureService?.() ?? false; } catch { return false; }
}

/** Battery optimisation exemption ("no restrictions"): true / false, or null
 *  when unknowable. The unlock listener survives OEM battery savers only with it. */
export function isIgnoringBatteryOptimizations(): boolean | null {
  try {
    const v = Native?.isIgnoringBatteryOptimizations?.() ?? -1;
    return v === -1 ? null : v === 1;
  } catch { return null; }
}

/** The system's battery-optimisation list (Play-safe; the user finds us there). */
export function openBatteryOptimizationList(): boolean {
  try { return Native?.openBatteryOptimizationList?.() ?? false; } catch { return false; }
}

/** MIUI/HyperOS Autostart management (falls back to app details). State unreadable. */
export function openMiuiAutostart(): boolean {
  try { return Native?.openMiuiAutostart?.() ?? false; } catch { return false; }
}

// ── Boot greeting + full-screen reminder (owner 2026-09-23) ──────────────────

/** Fully-qualified class Notifee launches as the fixed reminders' full-screen
 *  intent (the call-style verse card over the lock screen). */
export const FULL_SCREEN_REMINDER_ACTIVITY = 'expo.modules.overlaycards.FullScreenReminderActivity';

export interface BootGreetingPayload {
  channelId: string;
  channelName: string;
  deepLink: string;
  /** The pill label when this content backs the full-screen reminder. */
  ctaLabel: string;
  morning?: { title: string; body: string; imagePath: string };
  evening?: { title: string; body: string; imagePath: string };
}

/** Mirror today's verse so the boot / update receivers can post it natively
 *  the moment the phone restarts. Independent of the overlay-card switch. */
export function setBootGreeting(payload: BootGreetingPayload): boolean {
  try { return Native?.setBootGreeting?.(JSON.stringify(payload)) ?? false; } catch { return false; }
}

export function clearBootGreeting(): boolean {
  try { return Native?.clearBootGreeting?.() ?? false; } catch { return false; }
}

/** Android 14+: may our notifications take the whole screen? true / false, or
 *  null when unknowable (no module, older binary). Below 14 always true. */
export function canUseFullScreenIntent(): boolean | null {
  try {
    const v = Native?.canUseFullScreenIntent?.() ?? -1;
    return v === -1 ? null : v === 1;
  } catch { return null; }
}

/** The system page with our "Full-screen notifications" toggle (Android 14+;
 *  app details below). */
export function openFullScreenIntentSettings(): boolean {
  try { return Native?.openFullScreenIntentSettings?.() ?? false; } catch { return false; }
}

/** Show the full-screen reminder right now (dev/demo). */
export function previewFullScreenReminder(slot: 'morning' | 'evening'): boolean {
  try { return Native?.previewFullScreenReminder?.(slot) ?? false; } catch { return false; }
}

/** Take a visible card down without engaging it — called when our app comes
 *  to the foreground so a system window never sits over our own UI. */
export function dismissOverlayCard(): boolean {
  try { return Native?.dismissCard?.() ?? false; } catch { return false; }
}

/** Events queued by the cold receiver path, for logEvent(). Drained = cleared. */
export function drainOverlayEvents(): Array<{ n: string; t: number; p: Record<string, string> }> {
  try {
    const raw = Native?.drainEvents?.() ?? '[]';
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

/** Show one configured card right now (dev/demo; permission still required). */
export function previewOverlayCard(slot: 'morning' | 'evening' | 'quiz' | 'sleep' | 'plan'): boolean {
  try { return Native?.preview?.(slot) ?? false; } catch { return false; }
}

/** Milliseconds since a card was last tapped; Infinity if never/unavailable. */
export function msSinceLastOverlayTap(): number {
  try {
    const v = Native?.msSinceLastOverlayTap?.() ?? -1;
    return typeof v === 'number' && v >= 0 ? v : Infinity;
  } catch { return Infinity; }
}

// ── MIUI extras ──────────────────────────────────────────────────────────────
// Xiaomi/Redmi/POCO additionally gate background-shown overlays behind their
// own "Display pop-up windows while running in the background" permission.

export function isMiuiDevice(): boolean {
  if (Platform.OS !== 'android') return false;
  const c = Platform.constants as { Manufacturer?: string; Brand?: string };
  return /xiaomi|redmi|poco/i.test(`${c?.Manufacturer ?? ''} ${c?.Brand ?? ''}`);
}

/** MIUI's per-app permission editor (falls back to app details). */
export function openMiuiPermissionEditor(): boolean {
  try { return Native?.openMiuiPermissionEditor?.() ?? false; } catch { return false; }
}

/** true / false, or null when unknowable — treat null as "show the step". */
export function miuiBackgroundPopupAllowed(): boolean | null {
  try {
    const v = Native?.miuiBackgroundPopupAllowed?.() ?? -1;
    return v === -1 ? null : v === 1;
  } catch { return null; }
}
