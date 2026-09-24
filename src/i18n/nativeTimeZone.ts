// The device's IANA time zone, read BEFORE the FormatJS polyfill replaces
// Intl.DateTimeFormat (imports hoist, so this must be its own module that
// intlPolyfill imports first). The polyfill's default zone is UTC and nothing
// in the app ever set it, so every `toLocaleTimeString` on Android rendered
// UTC — the mood card said "4:14 PM" for a 09:14 check-in in Los Angeles
// (crash review 2026-09-24); the date screens only hid it with noon anchors.
function read(): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const loc = require('expo-localization') as { getCalendars?: () => Array<{ timeZone?: string | null }> };
    const tz = loc.getCalendars?.()[0]?.timeZone;
    if (tz) return tz;
  } catch { /* older binary without the module — fall through */ }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== 'UTC') return tz;
  } catch { /* no native Intl */ }
  return undefined;
}

export const NATIVE_TIME_ZONE: string | undefined = read();
