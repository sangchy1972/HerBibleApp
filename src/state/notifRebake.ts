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

const STAMP_KEY = 'notif:rebakeYmd:v1';
const SETTINGS_KEY = 'notifications:v1';
const LANG_KEY = 'ui:lang:v1';

export function localYmd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function asLang(raw: string | null): UILanguageCode {
  return UI_LANGUAGES.some(l => l.code === raw) ? (raw as UILanguageCode) : 'en';
}

/** True when a re-bake ran. Never throws — a refresh is not worth a headless crash. */
export async function rebakeRemindersIfStale(now: Date = new Date()): Promise<boolean> {
  try {
    const today = localYmd(now);
    if ((await AsyncStorage.getItem(STAMP_KEY)) === today) return false;
    await AsyncStorage.setItem(STAMP_KEY, today);
    const [rawSettings, rawLang] = await Promise.all([
      AsyncStorage.getItem(SETTINGS_KEY),
      AsyncStorage.getItem(LANG_KEY),
    ]);
    syncRichReminders(hydrateFromStorage(rawSettings), asLang(rawLang));
    return true;
  } catch {
    return false;
  }
}
