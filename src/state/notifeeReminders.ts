// Rich "big-picture" morning/evening prayer reminders via Notifee.
//
// WHY Notifee (not expo-notifications): expo-notifications on Android supports
// text only — no embedded big image. Notifee renders an AndroidStyle.BIGPICTURE
// notification (a prayer photo + title + expanded copy + a "PRAY" action button),
// matching the large-notification look the user wants.
//
// COEXISTENCE: Notifee owns ONLY the morning + night daily reminders (and the
// background re-engagement one-off). Everything else (plan slot, always-on
// extras, win-back, complete-streak, the enable-confirmation) stays on
// expo-notifications. To guarantee morning/evening never DOUBLE-fire, the expo
// scheduler always cancels its own morning/night ids and no longer schedules
// them (see NotificationsContext.syncScheduledNotifications) — Notifee is the
// sole writer for those two slots, using its OWN id namespace below.
//
// PERMISSION: Notifee never prompts here — all permission prompting stays on the
// existing expo paths. On Android 13+/iOS the OS grant is shared, so Notifee
// simply reads it (via expo's getPermissionsAsync) and schedules when granted.

import { Image, Platform } from 'react-native';
import notifee, {
  AndroidImportance,
  AndroidNotificationSetting,
  AndroidStyle,
  AndroidVisibility,
  type Notification,
} from '@notifee/react-native';
import { timestampTrigger } from './notifTrigger';
import { stampCrashKey } from '../services/firebase';
import { lookupString } from '../i18n/lookup';
import type { UILanguageCode } from './UILanguageContext';
import { pickDailyVariant, nextOccurrence, VARIANTS_PER_SLOT } from './reminderContent';
import { todayBgPictureUri, type BgSlot } from './notifBackgroundImage';
import { todayVerseForNotif, bannerVerseForSlot } from './notifVerse';
import { EVENING_STARTS_HOUR, hmOf } from './prayerClock';
import { overlayCardsSupported, FULL_SCREEN_REMINDER_ACTIVITY } from '../../modules/expo-overlay-cards';
import {
  NOTIFICATION_SOUNDS,
  getNotificationSound,
  hydrateNotificationSound,
  soundOptionFor,
} from '../constants/notificationSounds';

export type RichSlot = 'morning' | 'night';

// A Notifee picture can be a require() handle (number) or a uri/path string.
type Picture = number | string;

// morning slot → morning background, night slot → evening background.
const BG_FOR_SLOT: Record<RichSlot, BgSlot> = { morning: 'morning', night: 'evening' };

// Resolve the cached verse background for a slot on the day the trigger fires
// (`at`), falling back to the bundled asset when it hasn't been cached yet
// (offline first-launch etc.).
async function pictureForSlot(slot: RichSlot, at: Date): Promise<Picture> {
  const uri = await todayBgPictureUri(BG_FOR_SLOT[slot], at);
  return uri ?? PICTURES[slot];
}

// Notifee's OWN channel + ids — deliberately DISTINCT from the expo channel
// (`her-bible.daily`) and expo ids so the two libraries' registries never race
// or collide on a shared id.
export const NOTIFEE_CHANNEL = 'her-bible.daily.rich';
const NOTIFEE_IDS: Record<RichSlot, string> = {
  morning: 'her-bible.notifee.morning',
  night:   'her-bible.notifee.night',
};
// Ids from the retired leave-triggered "background nudge" — cancelled on sync so
// an upgraded install tears down any still-pending ones.
const RETIRED_NUDGE_IDS = ['her-bible.notifee.bgnudge.morning', 'her-bible.notifee.bgnudge.night', 'her-bible.notifee.reengage'];
const IOS_CATEGORY = 'her-bible.prayer.rich';
const BRAND_ROSE = '#E63F69';

// Bundled photos — offline-safe (resolvable even when the app is killed and a
// scheduled trigger fires with no network), unlike a CDN URL. Reuses the
// already-bundled Follow-Him day/night frames (woman in a field).
const PICTURES: Record<RichSlot, number> = {
  morning: require('../../assets/follow_him_day.webp'),
  night:   require('../../assets/follow_him_night.webp'),
};

// iOS attachments need a file/url string. If the picture is already a uri/path
// string use it directly; if it's a bundled require() handle, resolve it. On
// failure we omit the attachment (iOS then shows a text notification with the
// PRAY action — never a crash).
function iosAttachmentUri(picture: Picture): string | undefined {
  if (typeof picture === 'string') return picture;
  try { return Image.resolveAssetSource(picture)?.uri || undefined; } catch { return undefined; }
}

// ── Channel / category setup (idempotent, memoised per language) ──────────────
// Creating 4 Android notification channels + 1 hourly channel is a Binder IPC
// per channel. Inside Notifee's headless ReceiverService (Play Vitals ANR #7),
// syncRichReminders calls syncNotifeeReminders + syncNotifeeExtras +
// syncHourlyVerseBanner back to back — memoising per language avoids repeating
// 8+ channel IPCs on every sync while still refreshing whenever language changes.
let channelsReadyLang: UILanguageCode | null = null;
let hourlyChannelReadyLang: UILanguageCode | null = null;
let iosCategoryReadyLang: UILanguageCode | null = null;
let retiredNudgesCleaned = false;
let retiredExtrasCleaned = false;

export function __resetNotifeeRemindersForTest(): void {
  channelsReadyLang = null;
  hourlyChannelReadyLang = null;
  iosCategoryReadyLang = null;
  retiredNudgesCleaned = false;
  retiredExtrasCleaned = false;
}

async function cancelTriggersBatch(ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  if (typeof notifee.cancelTriggerNotifications === 'function') {
    try { await notifee.cancelTriggerNotifications([...ids]); return; } catch { /* fall back per-id */ }
  }
  for (const id of ids) {
    try { await notifee.cancelTriggerNotification(id); } catch { /* none pending */ }
  }
}

export async function ensureNotifeeChannel(lang: UILanguageCode): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await hydrateNotificationSound();
    if (channelsReadyLang === lang) return;
    const baseName = lookupString('notif.channel.name', lang);
    // Create the default channel plus one dedicated channel per custom chime
    // (Android 8+ locks a channel's sound on first creation).
    for (const opt of NOTIFICATION_SOUNDS) {
      await notifee.createChannel({
        id: opt.androidChannelId,
        name: opt.androidRaw ? `${baseName} · ${lookupString(opt.labelKey, lang)}` : baseName,
        importance: AndroidImportance.HIGH,   // heads-up banner + sound
        lights: true,
        lightColor: BRAND_ROSE,
        vibration: true,
        vibrationPattern: [0, 250, 250, 250],
        visibility: AndroidVisibility.PUBLIC,
        ...(opt.androidRaw ? { sound: opt.androidRaw } : {}),
      });
    }
    channelsReadyLang = lang;
  } catch { /* never crash on channel setup */ }
}

export async function ensureNotifeeIosCategory(lang: UILanguageCode): Promise<void> {
  if (Platform.OS !== 'ios') return;
  if (iosCategoryReadyLang === lang) return;
  try {
    await notifee.setNotificationCategories([
      { id: IOS_CATEGORY, actions: [{ id: 'pray', title: lookupString('notif.push.prayAction', lang), foreground: true }] },
    ]);
    iosCategoryReadyLang = lang;
  } catch { /* ignore — action button just won't show on iOS */ }
}

// ── Notification builder ──────────────────────────────────────────────────────
// Low-level big-picture builder. `picture` is the expanded photo + large icon
// (a bundled require handle OR a file:// uri from the daily-bg cache). `dataSlot`
// MUST be a value navigation/notifRoute understands: 'morning' | 'night' (a
// prayer the reminder is about), 'verse' (the hourly banner — the router picks
// the prayer by the clock at tap time), 'plan'. `fire` is the trigger's own
// clock time ("HH:MM"): the router reads it to tell a reminder tapped today
// from yesterday's, which opens as a make-up of that day (2026-10-01).
interface BigOpts {
  id: string;
  title: string;
  body: string;
  dataSlot: string;
  fire?: string;
  picture: Picture;
  lang: UILanguageCode;
  /** Android channel override (the hourly verse banner uses its own channel). */
  channelId?: string;
  /** Auto-dismiss after N ms (Android). Keeps a repeating stream from STACKING —
   *  each banner clears before the next fires, so the tray never piles up. */
  timeoutAfter?: number;
  /** iOS grouping key so a repeating stream collapses into ONE expandable group
   *  in Notification Center instead of N separate rows. */
  threadId?: string;
  /** Android: attach the call-style FullScreenReminderActivity as the
   *  notification's full-screen intent (owner 2026-09-23). On a locked or idle
   *  phone the OS launches it over the keyguard with the screen on; in use, it
   *  shows the heads-up banner instead. Android 14+ honours it only after the
   *  user's own "Full-screen notifications" toggle; before that the banner is
   *  all she sees. Only the four FIXED reminders carry it — never the hourly
   *  stream. Silently absent on a binary without the native module. */
  fullScreen?: boolean;
}
function buildBig(o: BigOpts): Notification {
  const pray = lookupString('notif.push.prayAction', o.lang);
  const iosUri = iosAttachmentUri(o.picture);
  const soundOpt = soundOptionFor(getNotificationSound());
  const resolvedChannel = o.channelId ?? soundOpt.androidChannelId;
  return {
    id: o.id,
    title: o.title,
    body: o.body,
    data: { slot: o.dataSlot, ...(o.fire ? { fire: o.fire } : {}) },
    android: {
      channelId: resolvedChannel,
      ...(o.channelId ? {} : soundOpt.androidRaw ? { sound: soundOpt.androidRaw } : {}),
      // Generated by the expo-notifications config plugin (app.json icon).
      // Omit `largeIcon: o.picture` — BIGPICTURE already renders the full photo
      // below, and passing a full-screen wallpaper as `largeIcon` caused excess
      // SystemUI / IconCompat bitmap pressure on Android.
      smallIcon: 'notification_icon',
      color: BRAND_ROSE,
      // BIGPICTURE = the large expanded photo; if the source can't be loaded
      // Notifee just shows a blank space, so this never throws. Body (the verse
      // text) is shown as the expanded summary line under the picture.
      style: { type: AndroidStyle.BIGPICTURE, picture: o.picture },
      pressAction: { id: 'default', launchActivity: 'default' },
      actions: [
        { title: pray, pressAction: { id: 'pray', launchActivity: 'default' } },
      ],
      visibility: AndroidVisibility.PUBLIC,
      importance: AndroidImportance.HIGH,   // heads-up banner from the top
      ...(o.timeoutAfter ? { timeoutAfter: o.timeoutAfter } : {}),
      ...(o.fullScreen && overlayCardsSupported()
        ? { fullScreenAction: { id: 'fullscreen', launchActivity: FULL_SCREEN_REMINDER_ACTIVITY } }
        : {}),
    },
    ios: {
      categoryId: IOS_CATEGORY,
      sound: o.channelId ? 'default' : soundOpt.iosSound,
      ...(iosUri ? { attachments: [{ url: iosUri }] } : {}),
      ...(o.threadId ? { threadId: o.threadId } : {}),
    },
  };
}

// The banners now show the DAY'S VERSE (reference + text), like the verse card —
// per the user's request to drop marketing copy from the big pictures. Falls
// back to the slot's rotating devotional copy only if the verse can't be
// resolved offline (should be rare — bundled verses always exist).
// `at` is the day the trigger will FIRE, not the day it is armed (2026-09-24
// review): a slot already past for today is armed for tomorrow, and baking
// today's verse into it showed her yesterday's card every morning — for good,
// once the headless re-bake repeated the same mistake from the first delivery.
async function verseTitleBody(slot: RichSlot, lang: UILanguageCode, at: Date): Promise<{ title: string; body: string }> {
  // morning slot → morning-segment verse, night slot → evening-segment verse,
  // matching the card (and applying the holiday override inside todayVerseForNotif).
  const v = await todayVerseForNotif(lang, slot === 'morning' ? 'morning' : 'evening', at);
  if (v && v.text) return { title: v.reference || lookupString('notif.channel.name', lang), body: v.text };
  const n = VARIANTS_PER_SLOT[slot];
  const k = ((pickDailyVariant(slot, at) - 1) % n) + 1;
  return {
    title: lookupString(`notif.push.${slot}.title.${k}`, lang),
    body:  lookupString(`notif.push.${slot}.body.${k}`, lang),
  };
}

// Auto-dismiss window for the fixed daily banners (Android) so they don't linger
// and stack with the hourly stream.
const FIXED_TIMEOUT_MS = 3 * 60 * 60_000;   // 3h

// ── Exact alarms (Android 12+) ────────────────────────────────────────────────
// SCHEDULE_EXACT_ALARM is declared; below Android 14 it is pre-granted, from 14
// on the user must grant it (Settings → Alarms & reminders). Every trigger
// below asks once per sync and shapes itself accordingly (state/notifTrigger):
// exact AlarmManager with the grant, WorkManager without — never "no trigger".
export async function exactAlarmAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return true;
  try {
    const s = await notifee.getNotificationSettings();
    // NOT_SUPPORTED (older OS) counts as allowed; only an explicit DISABLED demotes.
    return s.android.alarm !== AndroidNotificationSetting.DISABLED;
  } catch { return false; }
}

/** The system "Alarms & reminders" page for this app (Android 12+). */
export async function openExactAlarmSettings(): Promise<void> {
  try { await notifee.openAlarmPermissionSettings(); } catch { /* page unavailable on this OEM */ }
}

// A failed schedule used to vanish into `catch {}` — which is how the whole
// reminder set could be empty on Android 14+ for months without a trace.
// Still never throws (a reminder is not worth a crash), but leaves a
// Crashlytics key so the next report says which trigger refused and why.
function noteScheduleFailure(id: string, e: unknown): void {
  try { stampCrashKey('notif_schedule_fail', `${id}: ${String(e).slice(0, 140)}`); } catch { /* diagnostics never block */ }
}

// ── Daily reminder scheduling ─────────────────────────────────────────────────
// Serialize so an overlapping foreground/settings sync can't interleave a slow
// schedule after a fast cancel (mirrors the expo completeStreakChain pattern).
let chain: Promise<void> = Promise.resolve();

/** Resolves once every sync queued so far has finished (or failed). The
 *  headless re-bake awaits this so Notifee keeps the background task alive
 *  until the triggers are really re-created — a cancel-then-recreate chain cut
 *  short by process death would leave reminders silently missing. */
export function whenNotifeeIdle(): Promise<void> {
  return chain.then(() => undefined, () => undefined);
}

async function scheduleOne(slot: RichSlot, hour: number, minute: number, enabled: boolean, granted: boolean, lang: UILanguageCode, exact: boolean): Promise<void> {
  try { await notifee.cancelTriggerNotification(NOTIFEE_IDS[slot]); } catch { /* none pending */ }
  if (!enabled || !granted) return;
  const at = nextOccurrence(hour, minute);            // today if still ahead, else tomorrow
  const picture = await pictureForSlot(slot, at);     // that day's verse bg (bundled fallback)
  const { title, body } = await verseTitleBody(slot, lang, at);
  try {
    await notifee.createTriggerNotification(
      buildBig({ id: NOTIFEE_IDS[slot], title, body, dataSlot: slot, fire: hmOf(hour, minute), picture, lang, timeoutAfter: FIXED_TIMEOUT_MS, fullScreen: true }),
      timestampTrigger(at.getTime(), true, exact),
    );
  } catch (e) { noteScheduleFailure(NOTIFEE_IDS[slot], e); }
}

export interface RichSlotConfig { hour: number; minute: number; enabled: boolean }

/** Reconcile the Notifee morning/night triggers with current settings +
 *  permission. Called on mount, settings change, lang change, and foreground
 *  (the foreground re-run also refreshes the baked daily-variant content). */
export function syncNotifeeReminders(
  cfg: Record<RichSlot, RichSlotConfig>,
  granted: boolean,
  lang: UILanguageCode,
): void {
  chain = chain.then(async () => {
    // Hydrate custom chime on BOTH iOS and Android before building payloads!
    await hydrateNotificationSound();
    await ensureNotifeeChannel(lang);
    await ensureNotifeeIosCategory(lang);
    // Tear down the retired leave-triggered nudge ids once per session.
    if (!retiredNudgesCleaned) {
      retiredNudgesCleaned = true;
      await cancelTriggersBatch(RETIRED_NUDGE_IDS);
    }
    const exact = await exactAlarmAllowed();
    await scheduleOne('morning', cfg.morning.hour, cfg.morning.minute, cfg.morning.enabled, granted, lang, exact);
    await scheduleOne('night', cfg.night.hour, cfg.night.minute, cfg.night.enabled, granted, lang, exact);
  }).catch(() => {});
}

// ── Fixed-time daily EXTRAS as big pictures ────────────────────────────────────
// Reduced from four to TWO always-on devotional banners (per the user's "cut the
// ordinary pushes in half" so the copy pool lasts longer): a mid-morning and an
// evening slot. Content is the DAY'S VERSE (like the card), image is the daily
// verse background. data.slot maps to a valid PrayerFlow kind so a tap never
// crashes. The old four expo ids are still cancelled in NotificationsContext so
// an upgraded install never double-fires.
type ExtraBig = 'verse10' | 'verse21';
const EXTRA_BIG_IDS: Record<ExtraBig, string> = {
  verse10: 'her-bible.notifee.verse10',
  verse21: 'her-bible.notifee.verse21',
};
const EXTRA_BIG_CFG: Record<ExtraBig, { hour: number; minute: number; imgSlot: BgSlot; dataSlot: RichSlot }> = {
  verse10: { hour: 10, minute: 0, imgSlot: 'morning', dataSlot: 'morning' },
  verse21: { hour: 21, minute: 0, imgSlot: 'evening', dataSlot: 'night' },
};
const EXTRA_BIG_KEYS = Object.keys(EXTRA_BIG_CFG) as ExtraBig[];
// Ids of the extras we RETIRED (were big pictures in the prior version) so an
// upgraded install tears their pending triggers down instead of leaving them.
const RETIRED_EXTRA_IDS = ['her-bible.notifee.gospel14', 'her-bible.notifee.afternoon16'];

// `taken` = minutes-of-day of the ENABLED user reminders. An extra landing in
// the same minute as one of them stands down (2026-09-24 review): a morning
// reminder set to 10:00 and verse10 carry the same verse over the same photo,
// so she got the identical big picture twice at once. Morning's window is
// 0–17 and night's 18–23 (ReminderTimeScreen / NotificationsScreen), so only
// the same segment can ever collide — the verse IS the same one.
async function scheduleExtraBig(key: ExtraBig, granted: boolean, lang: UILanguageCode, exact: boolean, taken: ReadonlySet<number>): Promise<void> {
  try { await notifee.cancelTriggerNotification(EXTRA_BIG_IDS[key]); } catch { /* none pending */ }
  const c = EXTRA_BIG_CFG[key];
  if (!granted || taken.has(c.hour * 60 + c.minute)) return;
  const at = nextOccurrence(c.hour, c.minute);
  const picture = (await todayBgPictureUri(c.imgSlot, at)) ?? PICTURES[c.dataSlot];
  const { title, body } = await verseTitleBody(c.dataSlot, lang, at);
  try {
    await notifee.createTriggerNotification(
      buildBig({ id: EXTRA_BIG_IDS[key], title, body, dataSlot: c.dataSlot, fire: hmOf(c.hour, c.minute), picture, lang, timeoutAfter: FIXED_TIMEOUT_MS, fullScreen: true }),
      timestampTrigger(at.getTime(), true, exact),
    );
  } catch (e) { noteScheduleFailure(EXTRA_BIG_IDS[key], e); }
}

/** Reconcile the two fixed-time big-picture extras + tear down retired ids.
 *  Serialized on the same chain as the morning/night sync. `cfg` is the user
 *  reminders, so an extra sharing a minute with an enabled one can stand down. */
export function syncNotifeeExtras(cfg: Record<RichSlot, RichSlotConfig>, granted: boolean, lang: UILanguageCode): void {
  chain = chain.then(async () => {
    await hydrateNotificationSound();
    await ensureNotifeeChannel(lang);
    await ensureNotifeeIosCategory(lang);
    if (!retiredExtrasCleaned) {
      retiredExtrasCleaned = true;
      await cancelTriggersBatch(RETIRED_EXTRA_IDS);
    }
    const exact = await exactAlarmAllowed();
    const taken = new Set<number>();
    for (const c of Object.values(cfg)) if (c.enabled) taken.add(c.hour * 60 + c.minute);
    for (const k of EXTRA_BIG_KEYS) await scheduleExtraBig(k, granted, lang, exact, taken);
  }).catch(() => {});
}

// ── Hourly verse banner (the "keeps showing up when you open your phone") ──────
// The notification half of "there's always something when I pick up the
// phone" (the other half is the unlock-driven overlay card in
// modules/expo-overlay-cards): a big-picture verse banner every waking hour,
// each a DAILY-repeating trigger, sitting in the tray between fires so
// the lock screen is never empty for long — and each expiring just before the
// next, so nothing stacks. Content = the day's VERSE (like the card).
//
// NO STACKING — and note WHY this needs two different mechanisms.
//   • Android: `timeoutAfter` makes the OS drop the banner by itself, so at most
//     one is ever in the tray. This works.
//   • iOS: there is NO expiry for a local notification. `threadId` only makes
//     Notification Center COLLAPSE them into one group — it does not remove any.
//     The first cut of this treated threadId as iOS's timeoutAfter, which was
//     simply wrong: on a real iPhone all 15 stayed queued and the user's tray was
//     a wall of identical verses. There is no scheduling-side fix; the only way
//     to clear delivered iOS notifications is to call cancelDisplayedNotifications
//     while the app runs — which is what clearDeliveredBanners does below, on
//     every foreground.
// Fired at :30 past the hour so it never coincides with the :00 fixed reminders.
const HOURLY_CHANNEL = 'her-bible.verse.hourly';
const HOURLY_THREAD = 'her-bible.verse.hourly';
// EVERY HOUR, 08:30–22:30 = 15 banners a day (owner 2026-09-23: "改为每 1 小时
// 提醒一次"). History, because this has flipped once already: the first cut was
// hourly, the owner cut it to two-hourly on 2026-07-13 — not for the count
// alone but because every banner carried the DAY's verse, so the tray was
// seven copies of one sentence. That half is gone for good (each slot pulls a
// DIFFERENT verse — bannerVerseForSlot walks the library by slot index, 15
// slots stay distinct while a segment pool has ≥ 15 verses), so the density
// is now purely his call. On Android at most ONE banner is ever in the tray
// (timeoutAfter below); on iOS they collapse into one thread and are cleared
// on the next foreground (clearDeliveredBanners).
const HOURLY_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];   // :30 past each → 15/day
const HOURLY_MINUTE = 30;       // :30 → never collides with the :00 fixed slots
const HOURLY_TIMEOUT_MS = 55 * 60_000;    // Android: auto-clear just before the next one

async function ensureHourlyChannel(lang: UILanguageCode): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (hourlyChannelReadyLang === lang) return;
  try {
    await notifee.createChannel({
      id: HOURLY_CHANNEL,
      name: lookupString('notif.channel.name', lang),
      importance: AndroidImportance.HIGH,   // still heads-up (drops from the top)…
      lights: true,
      lightColor: BRAND_ROSE,
      vibration: false,                     // …but no buzz every hour
      visibility: AndroidVisibility.PUBLIC,
    });
    hourlyChannelReadyLang = lang;
  } catch { /* never crash on channel setup */ }
}

function hourlyId(hour: number): string {
  return `her-bible.notifee.verse.h${String(hour).padStart(2, '0')}`;
}

/** Drop banners the user has already walked past.
 *
 *  iOS has no notification expiry, so yesterday's banners sit in Notification
 *  Center forever until they're tapped or swiped. The app opening is proof she
 *  has seen them, so that's the moment to clear — this is the ONLY lever iOS
 *  gives us, and without it the tray grows without bound.
 *
 *  Only the hourly verse banners are touched: fixed prayer reminders and any
 *  other notification are left alone, because those are individually meaningful
 *  and the user may be keeping them on purpose.
 */
export function clearDeliveredBanners(): void {
  chain = chain.then(async () => {
    try {
      const displayed = await notifee.getDisplayedNotifications();
      const ids = displayed
        .map(d => d.notification?.id)
        .filter((id): id is string => !!id && id.startsWith('her-bible.notifee.verse.h'));
      if (ids.length) await notifee.cancelDisplayedNotifications(ids);
    } catch { /* best-effort — never break the foreground path */ }
  }).catch(() => {});
}

/** Reconcile the hourly verse banner set. Cancels the full 0–23 range first (so a
 *  narrowed window tears down cleanly), then schedules the waking-hours window.
 *  Called from syncRichReminders (mount / settings / lang / foreground) so the
 *  verse + background advance each day. */
export function syncHourlyVerseBanner(granted: boolean, lang: UILanguageCode): void {
  chain = chain.then(async () => {
    await ensureHourlyChannel(lang);
    await ensureNotifeeIosCategory(lang);
    // Tear down every hour id 0–23 in ONE batch IPC (was 24 sequential native
    // bridge/SQLite/AlarmManager calls inside ReceiverService — Play Vitals ANR #7).
    const allHourlyIds = Array.from({ length: 24 }, (_, h) => hourlyId(h));
    await cancelTriggersBatch(allHourlyIds);
    if (!granted) return;
    const exact = await exactAlarmAllowed();
    const fallbackTitle = lookupString('notif.channel.name', lang);
    // Backgrounds are per slot AND per day, and the 15 triggers straddle two
    // days (the hours already past are armed for tomorrow) — memoised so the
    // disk is asked at most four times, not fifteen.
    const pics = new Map<string, Picture>();
    for (let i = 0; i < HOURLY_HOURS.length; i++) {
      const h = HOURLY_HOURS[i];
      // Morning verses and photos until the app's own evening (18:00, state/
      // prayerClock) — the old 15:00 split put EVENING slots on the 15:30–17:30
      // banners, and a tap opened the evening prayer before the home allows it.
      const isMorning = h < EVENING_STARTS_HOUR;
      // The day this banner will FIRE — its verse and photo are that day's
      // (2026-09-24 review), not the sync day's.
      const at = nextOccurrence(h, HOURLY_MINUTE);
      // A DIFFERENT verse per slot — the whole point of the rewrite. Passing the
      // slot index walks the verse library instead of repeating the day's card
      // verse eight times.
      const verse = await bannerVerseForSlot(lang, i, isMorning ? 'morning' : 'evening', at);
      if (!verse?.text) continue;
      const imgSlot: RichSlot = isMorning ? 'morning' : 'night';
      const picKey = `${imgSlot}:${at.toDateString()}`;
      let picture = pics.get(picKey);
      if (picture === undefined) { picture = await pictureForSlot(imgSlot, at); pics.set(picKey, picture); }
      try {
        await notifee.createTriggerNotification(
          buildBig({
            id: hourlyId(h),
            title: verse.reference || fallbackTitle,
            body: verse.text,
            // A VERSE, not a prayer: the router picks the prayer by the clock at
            // tap time, never by this banner's hour.
            dataSlot: 'verse', fire: hmOf(h, HOURLY_MINUTE), picture, lang,
            channelId: HOURLY_CHANNEL, timeoutAfter: HOURLY_TIMEOUT_MS, threadId: HOURLY_THREAD,
          }),
          timestampTrigger(at.getTime(), true, exact),
        );
      } catch (e) { noteScheduleFailure(hourlyId(h), e); }
    }
  }).catch(() => {});
}
