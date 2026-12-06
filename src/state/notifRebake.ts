// Headless content refresh (owner 2026-09-23, "不开 app 也每天换内容"). Every
// reminder is a daily-repeating trigger whose title/body were baked at
// schedule time, so a reader who does not open the app for days keeps getting
// the same verse. Notifee's DELIVERED event runs our background handler
// (index.ts) with the JS engine up but no React tree — enough to read the
// persisted settings + language and run the same three syncs the provider
// runs on foreground. Once per local day: the first delivery of the day
// re-bakes that day's remaining slots and tomorrow's.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hydrateFromStorage, syncRichReminders } from './NotificationsContext';
import { UI_LANGUAGES, type UILanguageCode } from './UILanguageContext';
import { detectDeviceLanguage } from '../i18n/detectDeviceLanguage';

const STAMP_KEY = 'notif:rebakeYmd:v1';
const SETTINGS_KEY = 'notifications:v1';
const LANG_KEY = 'ui:lang:v1';

export function localYmd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function asLang(raw: string | null): UILanguageCode {
  if (raw && UI_LANGUAGES.some(l => l.code === raw)) return raw as UILanguageCode;
  // Unset `'ui:lang:v1'` means the user accepted her auto-detected device
  // language on first run without manually toggling the language picker —
  // match UILanguageContext's own device-locale detection instead of rebaking
  // all 19 rich notifications into English.
  if (raw == null && typeof detectDeviceLanguage === 'function') {
    const detected = detectDeviceLanguage();
    if (UI_LANGUAGES.some(l => l.code === detected)) return detected;
  }
  return 'en';
}

// One re-bake at a time: two deliveries landing together (a Doze batch) share
// the same run instead of queueing a second full cancel-and-recreate pass.
let inflight: Promise<boolean> | null = null;

/** True when a re-bake ran. Never throws — a refresh is not worth a headless
 *  crash. Resolves only after the triggers are re-created, and the day stamp
 *  is written AFTER that, so a run cut short by process death is retried by
 *  the next delivery instead of being counted as done. */
export function rebakeRemindersIfStale(now: Date = new Date()): Promise<boolean> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const today = localYmd(now);
      if ((await AsyncStorage.getItem(STAMP_KEY)) === today) return false;
      const [rawSettings, rawLang] = await Promise.all([
        AsyncStorage.getItem(SETTINGS_KEY),
        AsyncStorage.getItem(LANG_KEY),
      ]);
      const ran = await syncRichReminders(hydrateFromStorage(rawSettings), asLang(rawLang));
      // A sync that could not read the OS permission is skipped, not treated
      // as denied (2026-09-24 review) — and the day stays unstamped so the
      // next delivery retries it instead of waiting for a foreground.
      if (ran) await AsyncStorage.setItem(STAMP_KEY, today);
      return ran;
    } catch {
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
