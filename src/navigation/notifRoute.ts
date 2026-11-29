// A notification tap → where it lands. Pure, so every rule below is a unit test
// (`__tests__/notifRoute.test.ts`).
//
// The slots a notification carries in `data.slot` (state/notifeeReminders):
//   'morning' | 'night'  the user's two reminders and the 10:00 / 21:00 verse
//                        banners — a prayer the reminder is ABOUT. `data.fire`
//                        ("HH:MM") is the trigger's own clock time.
//   'verse'              the hourly verse banner (08:30–22:30) — a verse, not a
//                        prayer. Until 2026-10-01 these carried 'morning' or
//                        'night' by the hour, split at 15:00, so a 15:30 tap
//                        opened the EVENING prayer and credited it at 15:32,
//                        three hours before the home lets her start it — and
//                        with the morning done the same afternoon the day lit
//                        the flame on half a devotion (owner 2026-10-01: "理论上
//                        说我今日应该只完成了一半的 pray，应该得到的是树苗").
//   'plan'               plan reminders → the tabs.
//
// Rules:
//   • verse  → the prayer the CLOCK says (prayerKindAt: before 18:00 morning,
//              else evening). Already done today → the home; a banner never
//              hands out a second credit or an early evening.
//   • morning / night → that prayer, for the day the reminder was DELIVERED.
//              Delivered today → today's. Delivered on an earlier day (iOS
//              keeps an untapped banner in Notification Center for days) → a
//              MAKE-UP of that day while it is still open: within the week,
//              that slot not done, a verse for it — otherwise the home. The
//              delivery day is the platform's (`deliveredAt`) when it gives
//              one; else `data.fire` decides: a reminder tapped BEFORE its own
//              fire time today cannot be today's, so it is yesterday's. Neither
//              known → today's. The completion then lands on that date
//              (PrayerFlow `makeupYmd`), where the Activity list shows it as a
//              make-up — never as today's prayer.
//   • plan   → tabs; anything else → null (the caller does nothing).
import type { DeepLinkDest } from './deepLinkRoutes';
import { dayNumber } from '../state/backgroundPick';
import { ymdMinusDays } from '../services/missedPrayer';
import { hmOf, prayerKindAt, type PrayerKind } from '../state/prayerClock';

export interface NotifData { slot?: unknown; fire?: unknown }

export interface NotifRouteCtx {
  /** The tap. */
  now: Date;
  /** When the platform says the notification was delivered (ms or s since the
   *  epoch; expo's response carries it, Notifee's events do not). */
  deliveredAt?: number | null;
  todayYmd: string;
  /** Today's day-of-cycle for the daily verses (DailyVersesContext.todayDay). */
  todayDay: number;
  isDone: (ymd: string, kind: PrayerKind) => boolean;
  hasVerse: (day: number, kind: PrayerKind) => boolean;
}

/** How far back a late-tapped reminder may still open a make-up (the week
 *  strip's own window). */
export const MAKEUP_MAX_DAYS = 6;

const HM_RE = /^\d\d:\d\d$/;
const pad = (n: number) => String(n).padStart(2, '0');
// Local calendar day — kept here so this module pulls in no notification code.
const localYmd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function deliveredYmd(data: NotifData | null | undefined, ctx: NotifRouteCtx): string {
  const at = ctx.deliveredAt;
  if (typeof at === 'number' && Number.isFinite(at) && at > 0) {
    const ms = at < 1e12 ? at * 1000 : at;      // seconds vs milliseconds
    const ymd = localYmd(new Date(ms));
    return ymd > ctx.todayYmd ? ctx.todayYmd : ymd;   // a clock set back → today
  }
  const fire = typeof data?.fire === 'string' && HM_RE.test(data.fire) ? data.fire : null;
  if (fire && hmOf(ctx.now.getHours(), ctx.now.getMinutes()) < fire) return ymdMinusDays(ctx.todayYmd, 1);
  return ctx.todayYmd;
}

export function routeForNotification(data: NotifData | null | undefined, ctx: NotifRouteCtx): DeepLinkDest | null {
  const slot = data?.slot;
  if (slot === 'plan') return { screen: 'Tabs' };
  if (slot === 'memory') return { screen: 'ScriptureMemory', params: { source: 'notif' } };
  if (slot === 'quiz') return { screen: 'Quiz' };
  if (slot === 'verse') {
    const kind = prayerKindAt(ctx.now);
    return ctx.isDone(ctx.todayYmd, kind) ? { screen: 'Tabs' } : { screen: 'PrayerFlow', params: { kind } };
  }
  if (slot !== 'morning' && slot !== 'night') return null;
  const kind: PrayerKind = slot === 'morning' ? 'morning' : 'evening';
  const delivered = deliveredYmd(data, ctx);
  if (delivered === ctx.todayYmd) return { screen: 'PrayerFlow', params: { kind } };
  const daysAgo = dayNumber(ctx.todayYmd) - dayNumber(delivered);
  if (daysAgo < 1 || daysAgo > MAKEUP_MAX_DAYS) return { screen: 'Tabs' };
  if (ctx.isDone(delivered, kind)) return { screen: 'Tabs' };
  const day = ctx.todayDay - daysAgo;
  if (day < 1 || !ctx.hasVerse(day, kind)) return { screen: 'Tabs' };
  return { screen: 'PrayerFlow', params: { kind, day, makeupYmd: delivered } };
}

/** The `slot` dimension of the `notification_tap` event: 'night' joins the
 *  prayer_complete vocabulary as 'evening'; 'verse' and 'plan' stay. */
export function slotForLog(slot: unknown): string {
  return slot === 'night' ? 'evening' : String(slot ?? 'unknown');
}
