// Patch React Native's Hermes JS engine so `Date#toLocaleDateString`,
// `Intl.DateTimeFormat`, etc. actually work for the 6 non-English UI
// languages we support.
//
// **Why this exists.** Hermes ships only the `en-US` ICU locale by
// default on Android. `toLocaleDateString('zh-CN', ...)` silently falls
// back to `en-US`, producing English dates ("May 26", "Tuesday") even
// after the rest of the i18n pipeline is correctly localized. Visible
// symptom: PrayerScreen header reads "TUESDAY, MAY 26" while the rest
// of the chrome is in zh-Hans. iOS Hermes has full Intl, but ours is a
// cross-platform app — fix at the JS layer once.
//
// **What we do.** FormatJS polyfills replace the partial native impls
// with a JS implementation backed by CLDR locale data. Each `require`
// of `/locale-data/<lang>` registers that language's month names,
// weekday names, and format patterns with the polyfilled
// Intl.DateTimeFormat constructor.
//
// **Cost.** ~150 KB of locale data added to the JS bundle (split across
// 6 small `require()` calls). Worth it for correct localized dates
// app-wide — every `toLocaleDateString` / `toLocaleString` call we
// already shipped now just works.
//
// Import this file ONCE, as early as possible — `index.ts` runs it
// before `registerRootComponent(App)` so even the first paint has the
// polyfill in place.

// FIRST: capture the device zone before the polyfill can shadow native Intl.
import { NATIVE_TIME_ZONE } from './nativeTimeZone';

// iOS Hermes links Apple's full system ICU (`Intl.DateTimeFormat` already
// formats all 7 supported locales + native IANA timezones accurately), whereas
// Android Hermes ships only `en-US` ICU by default. Probe before loading the
// ~150 KB FormatJS + all-tz polyfill so iOS cold starts skip unnecessary work!
function needsDateTimePolyfill(): boolean {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return true;
    const probeDate = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));
    const enMonth = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(probeDate);
    const zhMonth = new Intl.DateTimeFormat('zh-CN', { month: 'long', timeZone: 'UTC' }).format(probeDate);
    const esMonth = new Intl.DateTimeFormat('es', { month: 'long', timeZone: 'UTC' }).format(probeDate);
    return zhMonth === enMonth || esMonth === enMonth;
  } catch {
    return true;
  }
}

if (needsDateTimePolyfill()) {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-getcanonicallocales/polyfill');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-locale/polyfill');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/polyfill');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/add-all-tz');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/de');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/en');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/es');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/fr');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/pt');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/zh');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  require('@formatjs/intl-datetimeformat/locale-data/zh-Hant');

  try {
    const DTF = Intl.DateTimeFormat as unknown as { __setDefaultTimeZone?: (tz: string) => void };
    if (NATIVE_TIME_ZONE && typeof DTF.__setDefaultTimeZone === 'function') DTF.__setDefaultTimeZone(NATIVE_TIME_ZONE);
  } catch { /* keep UTC rather than crash the entry file */ }
}
