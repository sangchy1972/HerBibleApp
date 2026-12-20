import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, AppState, InteractionManager, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useUILanguage, type UILanguageCode } from './UILanguageContext';
import { lookupString } from '../i18n/lookup';
import { logEvent, setUserProps } from '../services/firebase';
import { usePrayer } from './PrayerContext';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import { NOTIF_IDS, SLOTS, pickDailyVariant, type NotifKey } from './reminderContent';
import { syncNotifeeReminders, syncNotifeeExtras, syncHourlyVerseBanner, clearDeliveredBanners, whenNotifeeIdle } from './notifeeReminders';
import { clearDelivered } from './notifDelivery';
import {
  getInteractiveSlotMode, hydrateInteractiveSlotMode, subscribeInteractiveSlotMode,
  type InteractiveSlotMode,
} from './interactiveSlotPrefs';
import {
  getNotificationSound, hydrateNotificationSound, subscribeNotificationSound,
} from '../constants/notificationSounds';

// ─── Public types ─────────────────────────────────────────────────────────

// Quiz removed 2026-05-22 — feature not yet built, hidden from settings UI
// to avoid Play Store reviewer "incomplete feature" flags. If quiz lands
// later: restore the union member here + DEFAULTS entry + NOTIF_IDS entry +
// NotificationsScreen's SECTIONS row + add new push.quiz.* catalog keys.
// NotifKey / NOTIF_IDS / SLOTS / pickDailyVariant now live in ./reminderContent
// (shared, pure) so the Notifee scheduler and this expo scheduler stay in sync.
export type { NotifKey };

export interface NotifSettings {
  enabled: boolean;
  hour: number;     // 0-23
  minute: number;   // 0-59
}

export type NotifMap = Record<NotifKey, NotifSettings>;

// ─── Constants ────────────────────────────────────────────────────────────

const STORAGE_KEY = 'notifications:v1';
const RETIRED_EXPO_IDS_CLEARED_KEY = 'notifications:retiredExpoIdsCleared:v1';

const DEFAULTS: NotifMap = {
  morning: { enabled: true,  hour: 8,  minute: 0 },
  night:   { enabled: true,  hour: 20, minute: 0 },
  plan:    { enabled: false, hour: 19, minute: 0 },
};

const ACTION_CATEGORY = 'her-bible.prayer';
const ANDROID_CHANNEL = 'her-bible.daily';
// One-shot "finish your evening prayer to complete today" nudge — scheduled for
// 20:45 on days where morning is done but evening isn't; cancelled the instant
// evening completes or the day rolls. Stable id → replaces, never stacks.
const COMPLETE_STREAK_ID = 'her-bible.notif.completeStreak';

async function syncCompleteStreakNudge(mDone: boolean, eDone: boolean, todayYmd: string, lang: UILanguageCode): Promise<void> {
  const cancel = () => Notifications.cancelScheduledNotificationAsync(COMPLETE_STREAK_ID).catch(() => {});
  let granted = false;
  try { granted = (await Notifications.getPermissionsAsync()).granted; } catch { return; }
  if (!granted || !mDone || eDone) { await cancel(); return; }
  const [y, m, d] = todayYmd.split('-').map(Number);
  // 20:45 — between the 20:30 hourly verse banner and the 21:00 verse push,
  // clear of the 20:00 night reminder. It sat at 20:30 until the 2026-09-24
  // review: the same minute as the banner (notifeeReminders.HOURLY_MINUTE).
  const when = new Date(y, m - 1, d, 20, 45, 0, 0);
  if (when.getTime() <= Date.now()) { await cancel(); return; }   // already past 20:45 → skip today
  const v = (d % 3) + 1;                                            // 3 rotating copy variants
  await Notifications.scheduleNotificationAsync({
    identifier: COMPLETE_STREAK_ID,
    content: {
      title: lookupString(`notif.push.completeStreak.title.${v}`, lang),
      body:  lookupString(`notif.push.completeStreak.body.${v}`, lang),
      sound: 'default',
      categoryIdentifier: ACTION_CATEGORY,
      data: { slot: 'completeStreak' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: when,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  }).catch(() => {});
}

// Serialize complete-streak (re)scheduling so a fast cancel (evening done) can't
// be overtaken by a slow schedule on the same stable id, which would otherwise
// leave a stale "finish your evening prayer" push after the user already did.
let completeStreakChain: Promise<void> = Promise.resolve();
function requestCompleteStreakSync(mDone: boolean, eDone: boolean, todayYmd: string, lang: UILanguageCode): void {
  completeStreakChain = completeStreakChain.then(() => syncCompleteStreakNudge(mDone, eDone, todayYmd, lang)).catch(() => {});
}
const BRAND_ROSE = '#E63F69';

// ─── Pure helpers (no React) ──────────────────────────────────────────────

function buildScheduleRequest(slot: NotifKey, cfg: NotifSettings, lang: UILanguageCode): Notifications.NotificationRequestInput {
  const variant = pickDailyVariant(slot);
  return {
    identifier: NOTIF_IDS[slot],
    content: {
      title: lookupString(`notif.push.${slot}.title.${variant}`, lang),
      body:  lookupString(`notif.push.${slot}.body.${variant}`, lang),
      sound: 'default',
      categoryIdentifier: ACTION_CATEGORY,
      data: { slot },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: cfg.hour,
      minute: cfg.minute,
      // `channelId` belongs on the trigger (SDK 54 `DailyTriggerInput`),
      // not on content — putting it in content is silently ignored on
      // Android and the notification falls back to the default channel,
      // losing the brand-rose light + custom sound.
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  };
}

// Immediate confirmation push, fired the moment a reminder is switched ON. The
// real reminder uses a DAILY trigger, so it won't arrive until the next time
// the clock hits HH:MM (often hours away) — without this, turning a toggle on
// produces no visible result and feels broken. A ~2s delayed one-shot gives the
// user instant proof the pipeline works (permission + delivery + channel).
async function fireEnableConfirmation(cfg: NotifSettings, lang: UILanguageCode): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    // Stable id so toggling reminders on/off repeatedly replaces this one-shot
    // instead of stacking pending entries against the iOS 64-notification cap.
    identifier: 'her-bible.notif.confirm',
    content: {
      title: lookupString('notif.confirm.title', lang),
      body: lookupString('notif.confirm.body', lang, { time: formatHHMM(cfg.hour, cfg.minute) }),
      sound: 'default',
    },
    // A short interval (not null) so it reads as a real incoming push, and so we
    // can pin it to the brand channel on Android (channelId is only honoured on
    // the trigger). iOS ignores channelId.
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  });
}

// Reconcile the OS schedule with the current settings.
// morning + night + the 4 fixed devotional extras migrated to Notifee; their
// legacy expo IDs are torn down once per install (`clearRetiredExpoIdsOnce`) so
// we don't fire 6 redundant Android NotificationsService broadcasts on every
// launch and foreground resume (Play ANR 4cd16fc3). Expo now only owns `plan`
// here, and `scheduleNotificationAsync` overwrites `NOTIF_IDS.plan` in place.
async function syncScheduledNotifications(settings: NotifMap, lang: UILanguageCode): Promise<void> {
  await clearRetiredExpoIdsOnce();
  if (settings.plan.enabled) {
    await Notifications.scheduleNotificationAsync(buildScheduleRequest('plan', settings.plan, lang)).catch(err => {
      if (__DEV__) console.warn('[notifications] failed to schedule plan:', err);
    });
  } else {
    await Notifications.cancelScheduledNotificationAsync(NOTIF_IDS.plan).catch(err => {
      // Cancel-by-id throws when no schedule exists for that ID (cold
      // start, first launch, after permission denial). Silent in prod.
      if (__DEV__) console.warn('[notifications] cancel plan (likely first-launch):', err);
    });
  }
}

// Read the live OS permission (Notifee shares the same grant) so the Notifee
// sync only schedules when notifications are actually allowed. null = the read
// itself failed (no native module, a transient bridge error) — NOT a denial:
// until the 2026-09-24 review it read as `false`, which cancelled every Notifee
// trigger, and the headless re-bake then stamped the day so nothing retried
// before the next foreground. syncExtraNotifications already left its schedule
// alone on a throw; this now mirrors it.
async function notifPermissionGranted(): Promise<boolean | null> {
  try { return (await Notifications.getPermissionsAsync()).granted; } catch { return null; }
}

// (Re)schedule the rich Notifee morning/night reminders to match settings.
// Reads permission first (Notifee never prompts — prompting stays on expo).
// Resolves once the Notifee chain has drained, with whether the sync RAN (a
// failed permission read skips it and resolves false) — callers in the React
// tree ignore it; the headless re-bake (state/notifRebake) awaits it and
// stamps the day only on true.
export function syncRichReminders(settings: NotifMap, lang: UILanguageCode): Promise<boolean> {
  return notifPermissionGranted().then(granted => {
    if (granted == null) return false;
    const cfg = {
      morning: { hour: settings.morning.hour, minute: settings.morning.minute, enabled: settings.morning.enabled },
      night:   { hour: settings.night.hour,   minute: settings.night.minute,   enabled: settings.night.enabled },
    };
    syncNotifeeReminders(cfg, granted, lang);
    // Two fixed-time devotional big-picture extras (verse10/verse21) — always-on,
    // gated only on OS permission (and standing down for a user reminder in the
    // same minute). Legacy expo schedules are torn down in
    // syncExtraNotifications so they never double-fire after an upgrade.
    syncNotifeeExtras(cfg, granted, lang);
    // The hourly VERSE banner (waking hours) — the "there's always a banner when
    // I open my phone" experience, showing the day's verse. Single non-stacking
    // stream (auto-timeout on Android, grouped on iOS).
    syncHourlyVerseBanner(granted, lang);
    return true;
  }).then(ran => whenNotifeeIdle().then(() => ran)).catch(() => false);
}

// ─── Always-on "Other notifications" (no user toggle / time picker) ─────────
// Four fixed daily devotional pushes + a win-back series. These are NOT in the
// user's NotifMap settings — they're always on (gated only by OS permission)
// and surfaced read-only on the Other Notifications screen. Reusing the morning
// / night copy pools for the 10:00 / 21:00 slots keeps translation cost down;
// 16:00 (afternoon) and 14:00 (Gospel & Psalms) have their own copy.
type ExtraKey = 'verse10' | 'afternoon16' | 'verse21' | 'gospel14';
const EXTRA_IDS: Record<ExtraKey, string> = {
  verse10:     'her-bible.notif.verse10',
  afternoon16: 'her-bible.notif.afternoon16',
  verse21:     'her-bible.notif.verse21',
  gospel14:    'her-bible.notif.gospel14',
};
// copyKey → which `notif.push.<copyKey>.{title,body}.<n>` pool to read; variants
// MUST match the catalog count for that pool.
const EXTRA_CONFIG: Record<ExtraKey, { hour: number; minute: number; copyKey: string; variants: number }> = {
  verse10:     { hour: 10, minute: 0, copyKey: 'morning',   variants: 10 },
  afternoon16: { hour: 16, minute: 0, copyKey: 'afternoon', variants: 5 },
  verse21:     { hour: 21, minute: 0, copyKey: 'night',     variants: 10 },
  gospel14:    { hour: 14, minute: 0, copyKey: 'gospel',    variants: 5 },
};
const EXTRA_KEYS = Object.keys(EXTRA_IDS) as ExtraKey[];

// Read-only descriptor for the Other Notifications screen. These are always on
// and not user-configurable (display only) — label + description + fixed time.
export interface OtherNotifInfo { key: string; labelKey: string; descKey: string; time: string | null }
export const OTHER_NOTIFICATIONS: OtherNotifInfo[] = [
  { key: 'verse10',     labelKey: 'otherNotif.verse10.label',     descKey: 'otherNotif.verse10.desc',     time: '10:00' },
  { key: 'gospel14',    labelKey: 'otherNotif.gospel14.label',    descKey: 'otherNotif.gospel14.desc',    time: '14:00' },
  { key: 'afternoon16', labelKey: 'otherNotif.afternoon16.label', descKey: 'otherNotif.afternoon16.desc', time: '16:00' },
  { key: 'verse21',     labelKey: 'otherNotif.verse21.label',     descKey: 'otherNotif.verse21.desc',     time: '21:00' },
  { key: 'winback',     labelKey: 'otherNotif.winback.label',     descKey: 'otherNotif.winback.desc',     time: null },
];

// Win-back: a single notification fired N days after the user's last app open,
// rescheduled on every foreground so an ACTIVE user never receives one. Tapered
// (not daily) to avoid notification spam while still re-engaging across a month.
const WINBACK_ID_PREFIX = 'her-bible.notif.winback.';
const WINBACK_DAYS = [1, 2, 3, 5, 7, 10, 14, 21, 30] as const;
const WINBACK_HOUR = 10;
// Daily interactive prompt slot (v1.8.0 A2): defaults to Scripture Memory,
// switchable to Bible Quiz in Notifications or Overlay Cards settings.
const INTERACTIVE_NOTIF_ID = 'her-bible.notif.interactive';
const INTERACTIVE_HOUR = 15;

// Day-of-year rotation with a per-key salt (mirrors pickDailyVariant).
function pickVariant(saltKey: string, count: number): number {
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = Math.floor((now.getTime() - yearStart.getTime()) / 86_400_000);
  let salt = 0;
  for (let i = 0; i < saltKey.length; i++) salt = (salt * 31 + saltKey.charCodeAt(i)) >>> 0;
  return ((dayOfYear + salt) % count) + 1;
}

function buildExtraRequest(key: ExtraKey, lang: UILanguageCode, hour: number, minute: number): Notifications.NotificationRequestInput {
  const c = EXTRA_CONFIG[key];
  const variant = pickVariant(key, c.variants);
  return {
    identifier: EXTRA_IDS[key],
    content: {
      title: lookupString(`notif.push.${c.copyKey}.title.${variant}`, lang),
      body:  lookupString(`notif.push.${c.copyKey}.body.${variant}`, lang),
      sound: 'default',
      categoryIdentifier: ACTION_CATEGORY,
      data: { slot: key },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  };
}

// Collision avoidance: no two of OUR notifications fire at the exact same HH:MM.
// Given a desired (hour, minute) and the set of minutes-of-day already taken,
// step forward in 10-min increments to the first free slot. Hard limits: never
// push more than +60 min from the base and never cross midnight — a "21:00
// evening verse" must never wander to 2 AM. If the whole window is saturated
// (only possible with absurdly many user reminders), we accept a collision at
// the base time rather than firing at a nonsensical hour.
function nextFreeSlot(hour: number, minute: number, taken: Set<number>): { hour: number; minute: number } {
  const base = hour * 60 + minute;
  let chosen = base;
  for (let cand = base; cand <= base + 60 && cand < 24 * 60; cand += 10) {
    if (!taken.has(cand)) { chosen = cand; break; }
  }
  taken.add(chosen);
  return { hour: Math.floor(chosen / 60), minute: chosen % 60 };
}

let retiredExpoIdsClearedMem = false;
async function clearRetiredExpoIdsOnce(): Promise<void> {
  if (retiredExpoIdsClearedMem) return;
  try {
    if ((await AsyncStorage.getItem(RETIRED_EXPO_IDS_CLEARED_KEY)) === '1') {
      retiredExpoIdsClearedMem = true;
      return;
    }
  } catch {}
  const retiredIds = [
    NOTIF_IDS.morning,
    NOTIF_IDS.night,
    ...EXTRA_KEYS.map(k => EXTRA_IDS[k]),
  ];
  await Promise.all(
    retiredIds.map(id => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})),
  );
  retiredExpoIdsClearedMem = true;
  try { await AsyncStorage.setItem(RETIRED_EXPO_IDS_CLEARED_KEY, '1'); } catch {}
}

// Cancel + (re)schedule all always-on extras and the win-back series. Gated on
// OS permission: if not granted we clear them. When granted, stable identifiers
// replace in place on both iOS UNUserNotificationCenter and Android
// ExpoSchedulingDelegate without firing 14 pre-cancel broadcasts per sync.
const cancelAllExtras = () => Promise.all([
  ...EXTRA_KEYS.map(k => Notifications.cancelScheduledNotificationAsync(EXTRA_IDS[k]).catch(() => {})),
  Notifications.cancelScheduledNotificationAsync(INTERACTIVE_NOTIF_ID).catch(() => {}),
  ...WINBACK_DAYS.map(d => Notifications.cancelScheduledNotificationAsync(`${WINBACK_ID_PREFIX}${d}`).catch(() => {})),
]);

async function syncExtraNotifications(
  settings: NotifMap,
  lang: UILanguageCode,
  interactiveMode: InteractiveSlotMode,
): Promise<void> {
  // Check permission FIRST, before touching anything. A transient read failure
  // must NOT wipe an already-armed schedule (that would silently kill win-back
  // for the exact inactive users it targets). On throw → leave things as-is.
  let granted = false;
  try { granted = (await Notifications.getPermissionsAsync()).granted; }
  catch { return; }
  // Genuinely no permission → clear our slots (they can't fire anyway) and stop.
  if (!granted) { await cancelAllExtras(); return; }

  await clearRetiredExpoIdsOnce();

  // The four fixed-time devotional extras (verse10/gospel14/afternoon16/verse21)
  // are now Notifee BIG PICTURES (see notifeeReminders.syncNotifeeExtras). We
  // STILL cancel their legacy expo ids in cancelAllExtras() above so an upgraded
  // install's old plain-text schedules are torn down and can't double-fire next
  // to the new big-picture versions. Expo owns the interactive prompt + win-back here.
  const taken = new Set<number>();
  for (const s of SLOTS) if (settings[s].enabled) taken.add(settings[s].hour * 60 + settings[s].minute);
  const wb = nextFreeSlot(WINBACK_HOUR, 0, taken);
  const interactiveTime = nextFreeSlot(INTERACTIVE_HOUR, 0, taken);

  await Notifications.scheduleNotificationAsync({
    identifier: INTERACTIVE_NOTIF_ID,
    content: {
      title: lookupString(
        interactiveMode === 'memory' ? 'notif.push.memory.title' : 'notif.push.quiz.title',
        lang,
      ),
      body: lookupString(
        interactiveMode === 'memory' ? 'notif.push.memory.body' : 'notif.push.quiz.body',
        lang,
      ),
      sound: 'default',
      categoryIdentifier: ACTION_CATEGORY,
      data: { slot: interactiveMode },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: interactiveTime.hour,
      minute: interactiveTime.minute,
      ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
    },
  }).catch(() => {});

  const now = Date.now();
  await Promise.all(WINBACK_DAYS.map(d => {
    const date = new Date();
    date.setDate(date.getDate() + d);
    date.setHours(wb.hour, wb.minute, 0, 0);
    // A DATE trigger in the past is silently dropped by the OS. With WINBACK_DAYS
    // starting at 1 this never happens, but guard it so a future tweak (d=0, an
    // earlier hour, a clock change) can't quietly break delivery.
    if (date.getTime() <= now) {
      return Notifications.cancelScheduledNotificationAsync(`${WINBACK_ID_PREFIX}${d}`).catch(() => {});
    }
    return Notifications.scheduleNotificationAsync({
      identifier: `${WINBACK_ID_PREFIX}${d}`,
      content: {
        title: lookupString(`notif.winback.${d}.title`, lang),
        body:  lookupString(`notif.winback.${d}.body`, lang),
        sound: 'default',
        categoryIdentifier: ACTION_CATEGORY,
        data: { slot: 'winback', day: d },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL } : {}),
      },
    }).catch(err => {
      if (__DEV__) console.warn(`[notifications] failed to schedule winback ${d}:`, err);
    });
  }));
}

// Serialize extra-sync calls so two overlapping invocations (the settings/lang
// effect firing while an AppState 'active' handler runs) can never interleave
// their cancel/schedule phases and drop a freshly-armed notification. The
// optional debounce collapses rapid foreground churn (app-switching) — a re-sync
// skipped within the window is a no-op because nothing has changed.
let extraSyncChain: Promise<void> = Promise.resolve();
let lastExtraSyncAt = 0;
function requestExtraSync(
  settings: NotifMap,
  lang: UILanguageCode,
  interactiveMode: InteractiveSlotMode,
  debounceMs = 0,
): Promise<void> {
  const now = Date.now();
  if (debounceMs > 0 && now - lastExtraSyncAt < debounceMs) return extraSyncChain;
  lastExtraSyncAt = now;
  extraSyncChain = extraSyncChain.then(() => syncExtraNotifications(settings, lang, interactiveMode)).catch(() => {});
  return extraSyncChain;
}

/** Exported for the headless re-bake (state/notifRebake) — same parser the provider uses. */
export function hydrateFromStorage(raw: string | null): NotifMap {
  if (!raw) return DEFAULTS;
  let parsed: Partial<NotifMap>;
  try {
    parsed = JSON.parse(raw) as Partial<NotifMap>;
  } catch {
    return DEFAULTS;
  }
  // Strip orphan keys not in current DEFAULTS (e.g. older installs
  // persisted `quiz: {...}` which was removed 2026-05-22). Spreading
  // `{ ...DEFAULTS, ...parsed }` would silently KEEP the orphan and
  // re-persist it forever; instead copy only keys still in DEFAULTS.
  const merged: NotifMap = { ...DEFAULTS };
  for (const slot of SLOTS) {
    if (parsed[slot]) merged[slot] = { ...DEFAULTS[slot], ...parsed[slot] };
  }
  return merged;
}

// ─── Context ──────────────────────────────────────────────────────────────

interface NotificationsState {
  ready: boolean;
  settings: NotifMap;
  /** Live OS notification-permission status (refreshed on mount + foreground +
   *  after any grant). "Reminders actually active" = permissionGranted && a slot
   *  is enabled — DEFAULTS have slots enabled, so this flag is the real signal. */
  permissionGranted: boolean;
  /** Returns true when the toggle actually flipped — false if permission denial blocked it. */
  setEnabled: (key: NotifKey, value: boolean) => Promise<boolean>;
  setSchedule: (key: NotifKey, hour: number, minute: number) => void;
  /**
   * Fires the OS permission prompt DIRECTLY (no in-app rationale Alert) and,
   * on grant, turns on the default morning + evening reminders. For surfaces
   * that are themselves the rationale — e.g. the full-screen "Follow Him"
   * opt-in — so the user doesn't get a rationale-on-a-rationale. Returns
   * whether permission ended up granted.
   */
  requestPermissionAndEnableDefaults: () => Promise<boolean>;
  /** Read-only permission re-check (never prompts). For coming back from the
   *  system settings page — adopts a switch flipped outside the app.
   *  `adoptDefaults` also switches the two daily reminders on; pass it ONLY
   *  when permission was off before the trip, or it will resurrect reminders
   *  the user turned off herself in Profile → Notifications. */
  syncPermissionFromSystem: (adoptDefaults?: boolean) => Promise<boolean>;
  /** Atomically set BOTH reminder times + enable them and request OS permission,
   *  in a single persist (no stale-settings race). Returns whether permission
   *  ended up granted. Used by the "set your reminders" nudge. */
  configureReminders: (
    morning: { hour: number; minute: number },
    evening: { hour: number; minute: number },
  ) => Promise<boolean>;
  /** Enable ONE reminder slot at a specific time and request OS permission, in a
   *  single persist. Returns whether permission ended up granted. Used by the
   *  post-prayer "Make Prayer a Habit" sheet. */
  enableReminderAt: (key: NotifKey, hour: number, minute: number) => Promise<boolean>;
}

const Ctx = createContext<NotificationsState | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useUILanguage();
  const [settings, setSettings] = useState<NotifMap>(DEFAULTS);
  const settingsRef = useRef<NotifMap>(DEFAULTS);
  settingsRef.current = settings;
  const dirtyRef = useRef(false);
  // `ready` is state (not a ref) so the scheduling effect's dep graph is
  // explicit — the effect re-fires the moment hydration completes. A ref
  // wouldn't trigger that re-fire; current code only re-runs on settings
  // change which is coincidence rather than intent.
  const [ready, setReady] = useState(false);
  const [permissionGranted, setPermissionGranted] = useState(false);
  const interactiveMode = useSyncExternalStore(subscribeInteractiveSlotMode, getInteractiveSlotMode);
  const soundId = useSyncExternalStore(subscribeNotificationSound, getNotificationSound);
  useEffect(() => {
    void hydrateInteractiveSlotMode();
    void hydrateNotificationSound();
  }, []);
  const prayer = usePrayer();
  const todayYmd = useCurrentDayYmd();
  const lastRichSyncRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });

  // Every permission value this provider learns goes through here. A denied →
  // granted flip forgets the delivery stamp (notifDelivery.clearDelivered,
  // 2026-09-24 review) AND resets `lastExtraSyncAt` so returning from OS
  // Settings within 60s never skips scheduling extras / win-back / streak nudge.
  const lastPermRef = useRef<boolean | null>(null);
  const notePermission = useCallback((granted: boolean) => {
    if (lastPermRef.current === false && granted) {
      void clearDelivered();
      lastExtraSyncAt = 0;
      lastRichSyncRef.current = { sig: '', at: 0 };
    }
    lastPermRef.current = granted;
    setPermissionGranted(granted);
  }, []);

  // 1) Hydrate persisted settings from disk (once, on mount). If a write beat
  //    hydration, keep the user's live edit on top of the hydrated copy.
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => {
        if (!live) return;
        const disk = hydrateFromStorage(raw);
        setSettings(prev => {
          const next = dirtyRef.current ? prev : disk;
          settingsRef.current = next;
          return next;
        });
      })
      .catch(() => { /* fall through — defaults are already in state */ })
      .finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!ready || !dirtyRef.current) return;
    dirtyRef.current = false;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(settings)).catch(() => {});
  }, [ready, settings]);

  // 1b) Track OS notification permission on mount + every foreground, so
  //     consumers (reminder toggle, set-time popup) know whether reminders can
  //     actually fire (DEFAULTS enable slots even before permission is granted).
  //     Deferred past interactions + 600ms so cold/warm/hot start first frames
  //     never block on native NotificationManager Binder IPC.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let task: { cancel?: () => void } | null = null;
    const scheduleCheck = () => {
      if (timer) clearTimeout(timer);
      task?.cancel?.();
      task = InteractionManager.runAfterInteractions(() => {
        timer = setTimeout(() => {
          if (!alive) return;
          Notifications.getPermissionsAsync()
            .then(p => { if (alive) notePermission(!!p.granted); })
            .catch(() => {});
        }, 600);
      });
    };
    scheduleCheck();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') scheduleCheck(); });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      task?.cancel?.();
      sub.remove();
    };
  }, [notePermission]);

  // 1c) Complete-streak evening nudge — reschedule/cancel whenever prayer state,
  //     permission, or the calendar day changes (morning done + evening pending → 20:45 push).
  const initialStreakSyncDoneRef = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (initialStreakSyncDoneRef.current) {
      requestCompleteStreakSync(prayer.mDone, prayer.eDone, todayYmd, lang);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        if (!alive) return;
        initialStreakSyncDoneRef.current = true;
        requestCompleteStreakSync(prayer.mDone, prayer.eDone, todayYmd, lang);
      }, 1500);
    });
    return () => { alive = false; if (timer) clearTimeout(timer); task.cancel?.(); };
  }, [ready, permissionGranted, prayer.mDone, prayer.eDone, todayYmd, lang]);

  // 2) Configure the Android notification channel (once per mount / lang change).
  //    Deferred past cold-start Frame 1 — the OS persists the channel across
  //    launches so Binder IPC does not need to block initial Activity draw.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        if (!alive) return;
        Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
          name: lookupString('notif.channel.name', lang),
          importance: Notifications.AndroidImportance.HIGH,
          lightColor: BRAND_ROSE,
          sound: 'default',
          vibrationPattern: [0, 250, 250, 250],
          enableVibrate: true,
        }).catch(err => { if (__DEV__) console.warn('[notifications] channel setup failed:', err); });
      }, 1200);
    });
    return () => { alive = false; if (timer) clearTimeout(timer); task.cancel?.(); };
  }, [lang]);

  // 3) Register the action category (so the "Amen" button appears under each
  //    notification). Deferred past Frame 1 so cold start skips eager Binder IPC.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        if (!alive) return;
        Notifications.setNotificationCategoryAsync(ACTION_CATEGORY, [
          {
            identifier: 'amen',
            buttonTitle: lookupString('notif.push.amenAction', lang),
            options: { opensAppToForeground: true },
          },
        ]).catch(err => { if (__DEV__) console.warn('[notifications] action category setup failed:', err); });
      }, 1200);
    });
    return () => { alive = false; if (timer) clearTimeout(timer); task.cancel?.(); };
  }, [lang]);

  // 4) Sync OS-level schedule whenever settings, permission, chime, OR lang changes.
  //    First cold-start sync defers past Frame 1 + 1800ms so 19+ AlarmManager
  //    Binder IPCs never inflate Slow Cold Start rate; live user edits sync immediately.
  const initialScheduleDoneRef = useRef(false);
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      const sig = `${todayYmd}|${lang}|${soundId}|${permissionGranted ? 1 : 0}|${JSON.stringify(settings)}`;
      lastRichSyncRef.current = { sig, at: Date.now() };
      syncScheduledNotifications(settings, lang);
      syncRichReminders(settings, lang);  // rich Notifee morning/night reminders
      requestExtraSync(settings, lang, interactiveMode);   // interactive prompt + win-back (serialized; gated on OS permission inside)
    };
    if (initialScheduleDoneRef.current) {
      run();
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const task = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        if (!alive) return;
        initialScheduleDoneRef.current = true;
        run();
      }, 1800);
    });
    return () => { alive = false; if (timer) clearTimeout(timer); task.cancel?.(); };
  }, [ready, permissionGranted, settings, lang, soundId, interactiveMode, todayYmd]);

  // 5) Re-sync when the app returns to the foreground, deferred past the
  //    warm/hot-start first frame (1200ms) and debounced to 60s when unchanged
  //    so returning to the app never blocks UI draw on 19+ AlarmManager IPCs.
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let task: { cancel?: () => void } | null = null;
    const cancelPending = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      task?.cancel?.();
      task = null;
    };
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        cancelPending();
        return;
      }
      cancelPending();
      task = InteractionManager.runAfterInteractions(() => {
        timer = setTimeout(() => {
          timer = null;
          if (!alive || AppState.currentState !== 'active') return;
          requestExtraSync(settings, lang, interactiveMode, 60_000);
          const sig = `${todayYmd}|${lang}|${soundId}|${permissionGranted ? 1 : 0}|${JSON.stringify(settings)}`;
          const now = Date.now();
          if (lastRichSyncRef.current.sig !== sig || now - lastRichSyncRef.current.at >= 60_000) {
            lastRichSyncRef.current = { sig, at: now };
            if (SLOTS.some(s => settings[s].enabled)) syncScheduledNotifications(settings, lang);
            syncRichReminders(settings, lang);
          }
          clearDeliveredBanners();
        }, 1200);
      });
    });
    return () => { alive = false; cancelPending(); sub.remove(); };
  }, [ready, settings, lang, soundId, permissionGranted, interactiveMode, todayYmd]);

  // 6) (Removed) The leave-triggered "background re-engagement" nudge. Per user
  //    feedback it was unnecessary (and awkward — firing after they'd already
  //    prayed). Its job is now covered by the hourly VERSE banner scheduled in
  //    syncHourlyVerseBanner, which keeps a fresh banner in the tray through the
  //    day without hooking app-leave / device-unlock.

  // Durable analytics dimension — whether ANY reminder is currently on. Kept
  // live (ob_notifications only reflects the onboarding-time choice).
  useEffect(() => {
    if (!ready) return;
    setUserProps({ notif_enabled: SLOTS.some(s => settings[s].enabled) ? 'on' : 'off' });
  }, [ready, settings]);

  const updateSettings = useCallback((updater: (prev: NotifMap) => NotifMap): NotifMap => {
    const next = updater(settingsRef.current);
    settingsRef.current = next;
    dirtyRef.current = true;
    setSettings(next);
    return next;
  }, []);

  // Permission gate. On Android 13+ this surfaces the POST_NOTIFICATIONS
  // runtime prompt; on iOS it's the standard authorization sheet. If the
  // user has previously denied permanently (canAskAgain === false), the
  // OS won't let us prompt again — fall back to a localized rationale
  // alert with a shortcut to system Settings.
  const setEnabled = useCallback(async (key: NotifKey, value: boolean): Promise<boolean> => {
    if (value && !(await ensureNotificationPermission(lang))) return false;
    if (value) notePermission(true);   // got past the permission gate → granted
    const next = updateSettings(prev => ({ ...prev, [key]: { ...prev[key], enabled: value } }));
    logEvent('reminder_toggle', { key, enabled: value, source: 'settings' });
    // On enable, fire an instant confirmation so the user sees it works now —
    // the scheduled daily reminder itself won't arrive until HH:MM.
    if (value) fireEnableConfirmation(next[key], lang).catch(err => {
      if (__DEV__) console.warn('[notifications] confirmation push failed:', err);
    });
    return true;
  }, [lang, updateSettings, notePermission]);

  const setSchedule = useCallback((key: NotifKey, hour: number, minute: number) => {
    updateSettings(prev => ({ ...prev, [key]: { ...prev[key], hour, minute } }));
  }, [updateSettings]);

  const requestPermissionAndEnableDefaults = useCallback(async (): Promise<boolean> => {
    // Direct OS prompt — the calling surface (e.g. the onboarding notify step)
    // already explains why, so we skip the in-app rationale Alert. Call
    // requestPermissionsAsync FIRST, with no getPermissionsAsync pre-check:
    // that pre-check was a second serial native round-trip that delayed the
    // system dialog by a visible beat, and request itself is a safe no-op when
    // already granted / permanently denied (it just resolves with the current
    // status, no dialog). So the OS prompt now appears on the first bridge call.
    let granted = false;
    try {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    } catch { /* no native module (Expo Go / unsupported) — treat as denied */ }
    notePermission(granted);
    if (granted) {
      // Turn on the two daily reminders so the opt-in delivers value
      // immediately; the sync effect schedules them off this state change.
      // (Evening reminder's key is `night`.)
      updateSettings(prev => ({
        ...prev,
        morning: { ...prev.morning, enabled: true },
        night: { ...prev.night, enabled: true },
      }));
    }
    return granted;
  }, [updateSettings, notePermission]);

  const syncPermissionFromSystem = useCallback(async (adoptDefaults = false): Promise<boolean> => {
    let granted = false;
    try {
      granted = (await Notifications.getPermissionsAsync()).granted;
    } catch { /* no native module — treat as denied */ }
    notePermission(granted);
    if (granted && adoptDefaults) {
      updateSettings(prev => ({
        ...prev,
        morning: { ...prev.morning, enabled: true },
        night: { ...prev.night, enabled: true },
      }));
    }
    return granted;
  }, [updateSettings, notePermission]);

  const configureReminders = useCallback(async (
    m: { hour: number; minute: number },
    e: { hour: number; minute: number },
  ): Promise<boolean> => {
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    notePermission(granted);
    // One atomic persist: both times + enabled. If permission was denied the
    // times are still stored (they apply the moment permission is later granted).
    updateSettings(prev => ({
      ...prev,
      morning: { hour: m.hour, minute: m.minute, enabled: true },
      night:   { hour: e.hour, minute: e.minute, enabled: true },
    }));
    logEvent('reminder_toggle', { key: 'configure', enabled: true, source: 'nudge' });
    return granted;
  }, [updateSettings, notePermission]);

  const enableReminderAt = useCallback(async (key: NotifKey, hour: number, minute: number): Promise<boolean> => {
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    notePermission(granted);
    const next = updateSettings(prev => ({ ...prev, [key]: { hour, minute, enabled: true } }));
    logEvent('reminder_toggle', { key, enabled: true, source: 'habit' });
    // Instant confirmation push (parity with the settings toggle) — only when
    // permission actually granted.
    if (granted) fireEnableConfirmation(next[key], lang).catch(() => {});
    return granted;
  }, [updateSettings, lang, notePermission]);

  const value = useMemo<NotificationsState>(() => ({
    ready,
    settings,
    permissionGranted,
    setEnabled,
    setSchedule,
    requestPermissionAndEnableDefaults,
    syncPermissionFromSystem,
    configureReminders,
    enableReminderAt,
  }), [ready, settings, permissionGranted, setEnabled, setSchedule, requestPermissionAndEnableDefaults, syncPermissionFromSystem, configureReminders, enableReminderAt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Permission gate. Two distinct paths:
//
//   (1) Permission not yet asked (canAskAgain === true):
//       Google Play policy requires an in-app rationale BEFORE the OS
//       permission prompt for sensitive permissions. We show a localized
//       Alert explaining WHY we need notifications, gated by the user's
//       active opt-in (they tapped the morning-reminder toggle), with a
//       "Continue" button that fires the OS prompt. If they dismiss the
//       rationale, we never call requestPermissionsAsync — that satisfies
//       Play's "transparency before request" guideline.
//
//   (2) Permission denied permanently (canAskAgain === false):
//       OS won't show the system prompt anymore. Fall back to a localized
//       alert with a deep-link to system Settings so the user can flip
//       the permission manually.
//
// Either path returns a boolean — true only when the OS actually granted
// permission, so the calling toggle stays OFF on any decline path.
async function ensureNotificationPermission(lang: UILanguageCode): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;

  // Path 1: fresh prompt. Show rationale, await user consent, then OS prompt.
  if (current.canAskAgain) {
    const userAgreed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        lookupString('notif.permission.title', lang),
        lookupString('notif.permission.body', lang),
        [
          {
            text: lookupString('common.cancel', lang),
            style: 'cancel',
            onPress: () => resolve(false),
          },
          {
            text: lookupString('common.continue', lang),
            onPress: () => resolve(true),
          },
        ],
        // iOS dismissal via tap-outside / hardware back resolves to false
        // — `cancelable` doesn't apply on iOS but the explicit handler
        // covers both platforms.
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (!userAgreed) return false;
    const next = await Notifications.requestPermissionsAsync();
    return next.granted;
  }

  // Path 2: permanently denied — deep-link to Settings.
  Alert.alert(
    lookupString('notif.permission.title', lang),
    lookupString('notif.permission.body', lang),
    [
      { text: lookupString('common.cancel', lang), style: 'cancel' },
      { text: lookupString('common.openSettings', lang), onPress: () => Linking.openSettings().catch(() => {}) },
    ],
  );
  return false;
}

// ─── Public hooks ─────────────────────────────────────────────────────────

export function useNotifications(): NotificationsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationsProvider');
  return ctx;
}

export function formatHHMM(h: number, m: number): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
