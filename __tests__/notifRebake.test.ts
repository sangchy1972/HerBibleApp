// The headless once-a-day re-bake (dev-guide §10). Since the 2026-09-24 review
// it stamps the day only when the sync actually RAN: a `getPermissionsAsync`
// that throws used to read as "denied" — every Notifee trigger cancelled, the
// day stamped, and nothing retried until the next foreground.
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../src/state/NotificationsContext', () => ({
  hydrateFromStorage: jest.fn((raw: string | null) => ({ raw })),
  syncRichReminders: jest.fn(async () => true),
}));
jest.mock('../src/state/UILanguageContext', () => ({ UI_LANGUAGES: [{ code: 'en' }, { code: 'de' }] }));
const mockDetectDeviceLanguage = jest.fn(() => 'en');
jest.mock('../src/i18n/detectDeviceLanguage', () => ({
  detectDeviceLanguage: () => mockDetectDeviceLanguage(),
}));

import { syncRichReminders } from '../src/state/NotificationsContext';
import { rebakeRemindersIfStale } from '../src/state/notifRebake';

const sync = syncRichReminders as jest.Mock;
const STAMP_KEY = 'notif:rebakeYmd:v1';

describe('rebakeRemindersIfStale', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    sync.mockReset();
    sync.mockResolvedValue(true);
    mockDetectDeviceLanguage.mockReset();
    mockDetectDeviceLanguage.mockReturnValue('en');
  });

  it('a sync that could not read the permission leaves the day unstamped, so the next delivery retries it', async () => {
    sync.mockResolvedValueOnce(false);
    const day = new Date(2026, 8, 24, 8, 0);
    expect(await rebakeRemindersIfStale(day)).toBe(false);
    expect(await AsyncStorage.getItem(STAMP_KEY)).toBeNull();
    expect(await rebakeRemindersIfStale(day)).toBe(true);        // the retry ran and stamped
    expect(await AsyncStorage.getItem(STAMP_KEY)).toBe('2026-09-24');
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it('runs once per local day', async () => {
    const day = new Date(2026, 8, 25, 8, 0);
    expect(await rebakeRemindersIfStale(day)).toBe(true);
    expect(await rebakeRemindersIfStale(day)).toBe(false);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('hands the persisted settings and language to the sync; an unknown language falls back to en', async () => {
    await AsyncStorage.setItem('notifications:v1', '{"morning":{"hour":9}}');
    await AsyncStorage.setItem('ui:lang:v1', 'de');
    await rebakeRemindersIfStale(new Date(2026, 8, 26, 8, 0));
    expect(sync).toHaveBeenCalledWith({ raw: '{"morning":{"hour":9}}' }, 'de');
    await AsyncStorage.setItem('ui:lang:v1', 'xx');
    await rebakeRemindersIfStale(new Date(2026, 8, 27, 8, 0));
    expect(sync).toHaveBeenLastCalledWith({ raw: '{"morning":{"hour":9}}' }, 'en');
  });

  it('uses detectDeviceLanguage() when ui:lang:v1 has never been explicitly stored (auto-detected non-English install)', async () => {
    mockDetectDeviceLanguage.mockReturnValue('de');
    await AsyncStorage.setItem('notifications:v1', '{"morning":{"hour":8}}');
    await rebakeRemindersIfStale(new Date(2026, 8, 28, 8, 0));
    expect(sync).toHaveBeenLastCalledWith({ raw: '{"morning":{"hour":8}}' }, 'de');
  });
});
