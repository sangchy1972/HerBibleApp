// The Notifee schedulers end to end, with Notifee itself mocked (2026-09-24
// review): (1) a slot already past for today is armed for tomorrow and carries
// TOMORROW's verse — it used to carry today's; (2) a fixed extra (10:00 /
// 21:00) stands down while an enabled user reminder sits in its minute — the
// same verse over the same photo used to arrive twice at once.
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    createChannel: jest.fn(async () => {}),
    setNotificationCategories: jest.fn(async () => {}),
    cancelTriggerNotification: jest.fn(async () => {}),
    cancelTriggerNotifications: jest.fn(async () => {}),
    createTriggerNotification: jest.fn(async () => 'id'),
    getNotificationSettings: jest.fn(async () => ({ android: { alarm: 1 } })),
  },
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationSetting: { DISABLED: 0, ENABLED: 1 },
  AndroidStyle: { BIGPICTURE: 0 },
  AndroidVisibility: { PUBLIC: 1 },
  TriggerType: { TIMESTAMP: 0 },
  RepeatFrequency: { DAILY: 1 },
  AlarmType: { SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 },
}));
jest.mock('../modules/expo-overlay-cards', () => ({ overlayCardsSupported: () => false, FULL_SCREEN_REMINDER_ACTIVITY: 'x' }));
jest.mock('../src/services/firebase', () => ({ stampCrashKey: jest.fn() }));
jest.mock('../src/i18n/lookup', () => ({ lookupString: (key: string) => key }));
jest.mock('../src/services/dailyVersesService', () => ({
  getCachedDailyVerses: jest.fn(async () => null),
  getBundledDailyVerses: jest.fn(() => []),
  getCachedHolidayVerses: jest.fn(async () => null),
}));
jest.mock('../src/constants/holidayCalendar', () => ({ holidayIdForYmd: () => null }));

import notifee from '@notifee/react-native';
import { getBundledDailyVerses } from '../src/services/dailyVersesService';
import {
  syncNotifeeReminders,
  syncNotifeeExtras,
  syncHourlyVerseBanner,
  whenNotifeeIdle,
  type RichSlotConfig,
} from '../src/state/notifeeReminders';
import { nextOccurrence } from '../src/state/reminderContent';

const create = notifee.createTriggerNotification as jest.Mock;
const verses = [1, 2, 3, 4, 5, 6].flatMap(day => (['morning', 'evening'] as const).map(segment => ({
  day, segment, reference: { full_reference: `Ref ${day} ${segment}` }, modernText: `Text ${day} ${segment}`,
})));
type Cfg = Record<'morning' | 'night', RichSlotConfig>;
const cfg = (m: [number, number, boolean], n: [number, number, boolean] = [20, 0, true]): Cfg => ({
  morning: { hour: m[0], minute: m[1], enabled: m[2] },
  night:   { hour: n[0], minute: n[1], enabled: n[2] },
});
const scheduled = () => create.mock.calls.map(([n, trigger]) => ({ id: n.id as string, body: n.body as string, at: trigger.timestamp as number }));

beforeEach(async () => {
  // 21:00 on 2026-09-24, installed on the 20th: today is verse day 5, tomorrow day 6.
  jest.useFakeTimers({ now: new Date(2026, 8, 24, 21, 0), doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
  await AsyncStorage.clear();
  await AsyncStorage.setItem('daily-verses:first-launch-date', '2026-09-20');
  (getBundledDailyVerses as jest.Mock).mockReturnValue(verses);
  create.mockClear();
});
afterEach(() => { jest.useRealTimers(); });

describe('syncNotifeeReminders', () => {
  it('arms a slot already past for tomorrow with TOMORROW\'s verse, and one still ahead with today\'s', async () => {
    syncNotifeeReminders(cfg([8, 0, true], [22, 0, true]), true, 'en');
    await whenNotifeeIdle();
    const byId = Object.fromEntries(scheduled().map(s => [s.id, s]));
    const morning = byId['her-bible.notifee.morning'];
    expect(new Date(morning.at).getDate()).toBe(25);
    expect(morning.at).toBe(nextOccurrence(8, 0).getTime());
    expect(morning.body).toBe('Text 6 morning');                 // not 'Text 5 morning', the card of the day it was armed
    const night = byId['her-bible.notifee.night'];
    expect(new Date(night.at).getDate()).toBe(24);
    expect(night.body).toBe('Text 5 evening');
  });

  it('schedules nothing without the OS grant', async () => {
    syncNotifeeReminders(cfg([8, 0, true]), false, 'en');
    await whenNotifeeIdle();
    expect(scheduled()).toEqual([]);
  });
});

describe('syncNotifeeExtras', () => {
  const ids = () => scheduled().map(s => s.id);

  it('keeps both extras when no user reminder shares their minute', async () => {
    syncNotifeeExtras(cfg([8, 0, true]), true, 'en');
    await whenNotifeeIdle();
    expect(ids()).toEqual(['her-bible.notifee.verse10', 'her-bible.notifee.verse21']);
  });

  it('stands the 10:00 extra down for a morning reminder at 10:00 — same verse, same photo, once', async () => {
    syncNotifeeExtras(cfg([10, 0, true]), true, 'en');
    await whenNotifeeIdle();
    expect(ids()).toEqual(['her-bible.notifee.verse21']);
  });

  it('stands the 21:00 extra down for a night reminder at 21:00', async () => {
    syncNotifeeExtras(cfg([8, 0, true], [21, 0, true]), true, 'en');
    await whenNotifeeIdle();
    expect(ids()).toEqual(['her-bible.notifee.verse10']);
  });

  it('a DISABLED reminder in the same minute does not silence the extra', async () => {
    syncNotifeeExtras(cfg([10, 0, false]), true, 'en');
    await whenNotifeeIdle();
    expect(ids()).toEqual(['her-bible.notifee.verse10', 'her-bible.notifee.verse21']);
  });

  it('a nearby but different minute still fires both (only the exact minute collides)', async () => {
    syncNotifeeExtras(cfg([10, 5, true]), true, 'en');
    await whenNotifeeIdle();
    expect(ids()).toEqual(['her-bible.notifee.verse10', 'her-bible.notifee.verse21']);
  });
});

describe('syncHourlyVerseBanner IPC batching (Play Vitals ReceiverService ANR fix)', () => {
  it('cancels all 24 hourly slots in a single batch cancelTriggerNotifications call', async () => {
    const cancelBatch = notifee.cancelTriggerNotifications as jest.Mock;
    const cancelSingle = notifee.cancelTriggerNotification as jest.Mock;
    cancelBatch.mockClear();
    cancelSingle.mockClear();

    syncHourlyVerseBanner(false, 'en');
    await whenNotifeeIdle();

    expect(cancelBatch).toHaveBeenCalledTimes(1);
    expect(cancelBatch.mock.calls[0][0]).toHaveLength(24);
    expect(cancelSingle).not.toHaveBeenCalled();
  });
});
