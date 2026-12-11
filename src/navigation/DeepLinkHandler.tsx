import { useCallback, useEffect, useRef } from 'react';
import { Alert, Linking, AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import notifee, { EventType } from '@notifee/react-native';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from './types';
import { useAuth } from '../state/AuthContext';
import { useFeaturedPlans } from '../state/FeaturedPlansContext';
import { useOnboarding } from '../state/OnboardingContext';
import { useReminderInterstitial } from '../state/ReminderInterstitialContext';
import { deepLinkPath, routeForPath } from './deepLinkRoutes';
import { logEvent } from '../services/firebase';
import { suppressNextHotStart } from '../services/adFrequency';
import { PENDING_ROUTE_KEY, parsePendingRoute } from '../services/pendingNotifRoute';
import { suppressResumeSplash } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import { usePrayer } from '../state/PrayerContext';
import { useDailyVerses } from '../state/DailyVersesContext';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import { prayerKindAt } from '../state/prayerClock';
import { routeForNotification, slotForLog, type NotifData } from './notifRoute';
import type { DeepLinkDest } from './deepLinkRoutes';

// A notification tap that lands her IN the prayer flow must not open with the
// hot-start interstitial (owner 2026-08-17): she answered our own reminder to
// pray — the ad waits for prayer_end, which PrayerFlow already fires on
// completion. Suppress-only-for-PrayerFlow: taps that land on Tabs (plan slot,
// unknown slots) keep the normal hot-start behaviour. Works for the warm path
// because the app_open decision now waits a beat (adFrequency); on a cold
// start the launch overlay's `cold_start` ad reads the same flag
// (`requestLaunchAd`), so a reminder tap never opens on an ad either.
function suppressHotStartIfPrayer(dest: { screen: keyof RootStackParamList } | null): void {
  if (dest?.screen === 'PrayerFlow' || dest?.screen === 'ScriptureMemory' || dest?.screen === 'Quiz') {
    suppressNextHotStart();
  }
}

// `herbible://finishSignIn?<query>` (bounced from everlandapps.com/finishSignIn
// .html, the email magic-link redirect page) → the original https sign-in link
// the Firebase SDK expects, preserving the oobCode/mode query so
// signInWithEmailLink can complete the passwordless sign-in.
function emailLinkFromDeepLink(url: string): string | null {
  const path = url.replace(/^herbible:\/\//, '').split(/[?#]/)[0];
  if (path !== 'finishSignIn') return null;
  const q = url.includes('?') ? url.slice(url.indexOf('?')) : '';
  if (!/oobCode=/.test(q)) return null;
  return `https://everlandapps.com/finishSignIn.html${q}`;
}

// Configures foreground-notification behaviour + handles taps on:
//   • Local notifications scheduled by NotificationsContext
//     (morning/evening prayer reminders, plan reminders).
//   • Deep-link URLs from the home-screen widget
//     (herbible://verse-of-day etc.).
//
// Mounted INSIDE <NavigationContainer> so we can call `navigate()` from
// either handler. Returns null — it's a side-effect-only component.

// Show notifications as banners even when the app is in the foreground.
// Without this, foreground notifications are silently dropped (Expo
// defaults to "show: false"). The user explicitly opted into reminders;
// they should see them regardless of app state.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList:   true,
    shouldPlaySound:  true,
    shouldSetBadge:   false,
  }),
});

// A notification's `data` → destination lives in ./notifRoute (pure,
// unit-tested): the user's reminders and the 10:00 / 21:00 banners open the
// prayer they are about — for the day they were DELIVERED, as a make-up when
// that was an earlier day; the hourly verse banner opens the prayer the clock
// says (before 18:00 morning, else evening) and never a second credit. The
// evening boundary itself is state/prayerClock, shared with the home.

// What the tap resolved to, for the notification_tap event.
function destForLog(dest: DeepLinkDest | null): string {
  if (!dest) return 'none';
  if (dest.screen === 'ScriptureMemory') return 'memory';
  if (dest.screen === 'Quiz') return 'quiz';
  if (dest.screen !== 'PrayerFlow') return 'tabs';
  const p = (dest.params ?? {}) as { kind?: string; makeupYmd?: string };
  return `${p.makeupYmd ? 'makeup_' : ''}${p.kind ?? 'prayer'}`;
}

// URL → destination lives in ./deepLinkRoutes (pure, unit-tested): the
// widget's herbible://…, the overlay cards, and the email Worker's
// https://email.everlandapps.com/go?to=… Universal/App Links all share it.

// Dedup guard for notification-tap routing. `getLastNotificationResponseAsync`
// replays the SAME response for the entire process lifetime, and the response
// listener can also fire for the launching tap — so without a guard a single
// tap could navigate twice, or re-navigate to a stale target on a later
// foreground / component remount. Keyed by the notification identifier + its
// delivery date, so a genuine NEW tap (e.g. the next day's reminder → a
// different delivery date) still routes. Module-scoped so it survives remounts
// within the same app process.
let lastHandledNotifKey: string | null = null;

// One-shot guard so the Notifee cold-start replay (getInitialNotification +
// pending route) routes at most once per process, even across remounts.
let notifeeColdStartHandled = false;

// Same guard for Linking.getInitialURL() (2026-09-24 review). On Android it
// answers with the activity's launch intent for the whole process, and the
// deep-link effect re-runs on a language switch (getSummary's identity) and on
// the treeEpoch remount after a cloud restore — each replay reset the stack
// back to the launch target (a boot-greeting verse-of-day open, then a
// language change: back to the verse). The 'url' listener is untouched.
let initialUrlHandled = false;


function notifResponseKey(response: Notifications.NotificationResponse): string {
  const req = response.notification.request;
  // `notification.date` is the delivery timestamp; distinguishes repeat
  // deliveries of the same stable scheduled identifier across days.
  const date = (response.notification as { date?: number }).date ?? '';
  return `${req.identifier}:${date}`;
}

// Route to a destination SAFELY from any state. A warm notification or
// deep-link tap can arrive while a fullScreenModal (PrayerFlow, GospelPsalm,
// PlanDayDone, RemoveAds, AddWidget) is presented; `navigate` across that
// boundary presents the target as a sheet ON TOP of the modal instead of
// dismissing it — the same artifact PlanDayDone had to fix. `reset` rebuilds
// the stack, so the destination is always the only thing on screen, and a
// PrayerFlow target always remounts (so its `kind` param is re-read).
function resetTo(
  navigation: NavigationProp<RootStackParamList>,
  screen: keyof RootStackParamList,
  params?: object,
): void {
  // Every tap-entry (notification, widget, overlay card, deep link) routes
  // through here — stamp it so the resume splash's one-beat re-check never
  // covers a destination she explicitly chose (swarm v1.5.0).
  suppressResumeSplash();
  const routes = screen === 'Tabs'
    ? [{ name: 'Tabs' as const, params }]
    : [{ name: 'Tabs' as const }, { name: screen, params }];
  (navigation.reset as any)({ index: routes.length - 1, routes });
}

export default function DeepLinkHandler() {
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const onboarding = useOnboarding();
  const reminder = useReminderInterstitial();
  // `RootNavigator` only mounts `<Stack.Navigator>` once BOTH onboarding and the
  // returning-user FollowHim gate are cleared. Any cold-start notification or
  // non-auth deep link arriving earlier must be held and flushed the instant the
  // stack mounts instead of calling `navigation.reset` into a null navigator!
  const stackReady = onboarding.ready && onboarding.done && reminder.ready && !reminder.shouldShow;
  const stackReadyRef = useRef(stackReady);
  stackReadyRef.current = stackReady;
  const pendingDestRef = useRef<DeepLinkDest | null>(null);
  const dispatchDest = useCallback((dest: DeepLinkDest | null) => {
    if (!dest) return;
    if (!stackReadyRef.current) {
      pendingDestRef.current = dest;
      return;
    }
    resetTo(navigation, dest.screen, dest.params);
  }, [navigation]);
  useEffect(() => {
    if (!stackReady || !pendingDestRef.current) return;
    const dest = pendingDestRef.current;
    pendingDestRef.current = null;
    resetTo(navigation, dest.screen, dest.params);
  }, [stackReady, navigation]);
  // Bundled plan summaries gate the plan deep link: an unknown slug lands on
  // the Explore tab instead of a detail page that would read a null summary.
  const { getSummary } = useFeaturedPlans();
  const { completeEmailLink } = useAuth();
  const t = useT();
  const { recordOn } = usePrayer();
  const { getVerse, todayDay } = useDailyVerses();
  const todayYmd = useCurrentDayYmd();
  // The router's view of the day is read at TAP time — the listener effects
  // below subscribe once, so they must not capture a render's values.
  const notifCtx = useRef({ recordOn, getVerse, todayDay, todayYmd });
  notifCtx.current = { recordOn, getVerse, todayDay, todayYmd };
  const routeNotification = useCallback((data: NotifData | null | undefined, deliveredAt: number | null | undefined): DeepLinkDest | null => {
    const c = notifCtx.current;
    return routeForNotification(data, {
      now: new Date(),
      deliveredAt,
      todayYmd: c.todayYmd,
      todayDay: c.todayDay,
      isDone: (ymd, kind) => (kind === 'morning' ? c.recordOn(ymd).m : c.recordOn(ymd).e),
      hasVerse: (day, kind) => c.getVerse(day, kind) != null,
    });
  }, []);

  // Handle notification taps — both the warm path (app already running)
  // and the cold path (app was killed; tap launches it). Expo exposes
  // both via the same listener: a tap fires the listener immediately if
  // the app launched, and the *last* response is replayed via
  // getLastNotificationResponseAsync on cold start so we never miss it.
  useEffect(() => {
    let mounted = true;

    const handle = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const key = notifResponseKey(response);
      if (key === lastHandledNotifKey) return; // already routed this exact tap
      lastHandledNotifKey = key;
      const data = response.notification.request.content.data as NotifData | undefined;
      // expo stamps the delivery time on the response — the router's best
      // evidence for WHICH day's reminder this was.
      const deliveredAt = (response.notification as { date?: number }).date ?? null;
      const dest = routeNotification(data, deliveredAt);
      // notification_tap — 'night' → 'evening' so it joins prayer_complete /
      // gospel_psalm_complete in BigQuery; `dest` says what the tap opened.
      logEvent('notification_tap', { slot: slotForLog(data?.slot), dest: destForLog(dest) });
      suppressHotStartIfPrayer(dest);
      dispatchDest(dest);
    };

    // Cold start — replay the last notification tap that opened the app (once).
    Notifications.getLastNotificationResponseAsync()
      .then((response) => { if (mounted) handle(response); })
      .catch(() => { /* no-op; first launch with no prior notification */ });

    // Warm path — every subsequent tap while the app is alive.
    const sub = Notifications.addNotificationResponseReceivedListener(handle);

    return () => { mounted = false; sub.remove(); };
  }, [dispatchDest, routeNotification]);

  // Handle taps on the RICH Notifee morning/evening reminders (their own event
  // system, separate from expo's above). Covers three arrival paths:
  //   • warm tap (app alive)              → onForegroundEvent
  //   • cold-start body tap (app killed)  → getInitialNotification
  //   • PRAY action from killed/bg state  → pending route persisted by the
  //     index.ts background handler, drained here
  useEffect(() => {
    let mounted = true;

    // Notifee's events carry no delivery time; the router falls back to the
    // trigger's own `fire` time (a reminder tapped before it fired today is
    // yesterday's).
    const routeData = (data: NotifData | null | undefined, src: string) => {
      if (!mounted) return;
      const dest = routeNotification(data, null);
      if (!dest) return;
      suppressHotStartIfPrayer(dest);
      logEvent('notification_tap', { slot: slotForLog(data?.slot), dest: destForLog(dest), src });
      dispatchDest(dest);
    };

    const drainPending = async (src: string) => {
      try {
        const pending = await AsyncStorage.getItem(PENDING_ROUTE_KEY);
        if (!pending) return false;
        await AsyncStorage.removeItem(PENDING_ROUTE_KEY);   // clear BEFORE routing → no double
        // A stash nobody drained in time is a plain open, not a reminder she
        // answered (pendingNotifRoute, 2026-09-24 review).
        const fresh = parsePendingRoute(pending);
        if (!fresh) return false;
        routeData({ slot: fresh.slot, fire: fresh.fire }, src);
        return true;
      } catch { return false; }
    };

    // Cold start (once per process): a persisted PRAY-action route wins; else the
    // Notifee notification that launched the app (body tap).
    if (!notifeeColdStartHandled) {
      notifeeColdStartHandled = true;
      (async () => {
        if (await drainPending('bg_action')) return;
        try {
          const initial = await notifee.getInitialNotification();
          const data = initial?.notification?.data as NotifData | undefined;
          if (data?.slot) routeData(data, 'cold');
        } catch { /* no launching notification */ }
      })();
    }

    // Warm taps (body or PRAY action) while the app is alive.
    const unsubFg = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS || type === EventType.ACTION_PRESS) {
        const data = detail.notification?.data as NotifData | undefined;
        if (data?.slot) routeData(data, 'fg');
      }
    });

    // PRAY action pressed while backgrounded-but-not-killed → the background
    // handler wrote a pending route; drain it when we return to the foreground.
    const appSub = AppState.addEventListener('change', s => {
      if (s === 'active') drainPending('bg_resume');
    });

    return () => { mounted = false; unsubFg(); appSub.remove(); };
  }, [dispatchDest, routeNotification]);

  // Handle deep-link URLs: email magic-link completion, widget taps, etc.
  // Same warm/cold split as notifications.
  useEffect(() => {
    let mounted = true;

    const handleUrl = (url: string | null) => {
      if (!mounted || !url) return;
      // Email magic-link → complete passwordless sign-in (onAuthChanged then
      // flips the app to signed-in). Swallows errors so a stale/expired link
      // can't crash the launch.
      const emailLink = emailLinkFromDeepLink(url);
      if (emailLink) {
        completeEmailLink(emailLink).catch((e: unknown) => {
          // Opened on a phone that never asked for it: Firebase needs the email
          // the request stashed, and this device has none (NO_PENDING_EMAIL) —
          // without a word she just lands on home (2026-09-24 review). Every
          // other failure stays silent; SignInSheet shows linkFailed when open.
          if ((e as { message?: unknown } | null)?.message === 'NO_PENDING_EMAIL') {
            Alert.alert(t('auth.emailLink.otherDevice.title'), t('auth.emailLink.otherDevice.body'));
          }
        });
        return;
      }
      const dest = routeForPath(deepLinkPath(url), { hasPlan: slug => !!getSummary(slug), kindByTime: () => prayerKindAt(new Date()) });
      // Same rule for the widget's herbible://prayer link — an entry WE invited
      // into the prayer flow doesn't open with an ad either.
      suppressHotStartIfPrayer(dest);
      dispatchDest(dest);
    };

    // Cold start (once per process). The latch closes only when a mounted run
    // consumes the answer: a run torn down before the OS replied leaves it open
    // so the next run asks again, and the launch URL is never lost.
    if (!initialUrlHandled) {
      Linking.getInitialURL().then(url => {
        if (!mounted) return;
        initialUrlHandled = true;
        handleUrl(url);
      }).catch(() => {});
    }
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));

    return () => { mounted = false; sub.remove(); };
  }, [dispatchDest, completeEmailLink, getSummary, t]);

  return null;
}
