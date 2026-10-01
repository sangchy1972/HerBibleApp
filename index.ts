// MUST be the very first import — patches Hermes's incomplete Intl impl
// with full CLDR locale data for all 7 UI languages before any module
// has a chance to call `toLocaleDateString` or `new Intl.DateTimeFormat`.
// See src/i18n/intlPolyfill.ts for the why.
import './src/i18n/intlPolyfill';
// Second: wraps StyleSheet.create so every iOS text size is +5% (owner
// 2026-09-17). Must precede App — module-scope stylesheets run at import.
import './src/utils/iosTypeScale';

import { registerRootComponent } from 'expo';
import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import notifee, { EventType } from '@notifee/react-native';
import { ensureOverlayService } from './modules/expo-overlay-cards';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { PENDING_ROUTE_KEY } from './src/services/pendingNotifRoute';
import { installCrashDiagnostics } from './src/services/crashDiagnostics';
import { stampDelivered } from './src/state/notifDelivery';
import { rebakeRemindersIfStale } from './src/state/notifRebake';

import App from './App';
import { widgetTaskHandler } from './widgets/widget-task-handler';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately.
// Fatal-error context for Crashlytics (render-storm key for React's
// update-depth guard) — wraps RN's global handler, which already exists here.
installCrashDiagnostics();

registerRootComponent(App);

// Register the Android home-screen widget handler. Android invokes our
// task handler in a headless process when the widget is added, updated
// (every 6 hours per widgetprovider_verseofday.xml), resized, or clicked.
// The handler reads the cached verse from AsyncStorage and renders the
// VerseOfDayWidget JSX into RemoteViews. iOS has no equivalent — widget
// support there would require a separate WidgetKit extension target.
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(widgetTaskHandler);
}

// Notifee background event handler — runs in a HEADLESS JS context when the user
// taps a rich prayer reminder (or its "PRAY" action) while the app is killed or
// backgrounded. There's no React/navigation tree here, so we persist a pending
// route that DeepLinkHandler drains on the next foreground, then dismiss the
// notification. MUST be registered at the entry (not inside a component) so it
// survives a cold start. The whole body is guarded — a throw here crashes the
// headless task.
// Deliveries while the app is open stamp the same key (foreground events
// never reach the background handler). Registered at the entry for the same
// reason as the handler below. Guarded: a stamp must never throw into RN.
notifee.onForegroundEvent(({ type }) => {
  try { if (type === EventType.DELIVERED) void stampDelivered(); } catch { /* never throw */ }
});

notifee.onBackgroundEvent(async ({ type, detail }) => {
  try {
    if (type === EventType.DELIVERED) {
      // A reminder just landed with the app dead — the OS has proven it will
      // wake us right now, so spend the moment restarting the overlay cards'
      // unlock listener if an OEM battery saver took it down (idempotent),
      // stamp the delivery (the Notifications screen's "nothing has reached
      // you for N hours" reads it), and once a day re-bake tomorrow's
      // content so a reader who never opens the app still gets a new verse.
      ensureOverlayService();
      await stampDelivered();
      // Awaited on purpose: Notifee keeps this headless task alive (60 s
      // budget) only as long as the returned promise is pending, and the
      // re-bake cancels triggers before re-creating them.
      await rebakeRemindersIfStale();
      return;
    }
    if (type === EventType.PRESS || type === EventType.ACTION_PRESS) {
      const data = detail.notification?.data;
      const slot = data?.slot;
      if (slot === 'morning' || slot === 'night' || slot === 'verse') {
        // `at` lets the readers age it out (pendingNotifRoute, 2026-09-24
        // review): a stash nobody drained — she swiped the launching app away
        // before the navigator mounted — must not route a plain open days
        // later into the prayer flow.
        // `fire` lets the router tell a reminder tapped today from yesterday's
        // (navigation/notifRoute).
        await AsyncStorage.setItem(PENDING_ROUTE_KEY, JSON.stringify({ slot, at: Date.now(), ...(typeof data?.fire === 'string' ? { fire: data.fire } : {}) }));
      }
      const id = detail.notification?.id;
      if (id) await notifee.cancelNotification(id).catch(() => {});
    }
  } catch {
    /* headless task must never throw */
  }
});
