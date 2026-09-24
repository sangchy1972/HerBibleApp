// Reminder content is baked for the day the trigger FIRES, not the day it is
// armed (2026-09-24 review): a morning slot synced at 21:00 is armed for
// tomorrow 08:00 and used to carry today's verse and photo — so every morning
// she read yesterday's card while the home screen showed today's, and the
// headless re-bake made it permanent. These pin the `forDate` derivation in
// the three pure resolvers the Notifee schedulers call.
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../src/services/dailyVersesService', () => ({
  getCachedDailyVerses: jest.fn(async () => null),
  getBundledDailyVerses: jest.fn(() => []),
  getCachedHolidayVerses: jest.fn(async () => null),
}));
jest.mock('../src/constants/holidayCalendar', () => ({ holidayIdForYmd: () => null }));
// Only the files PrayerBackgroundsContext would have on disk exist.
const mockOnDisk = new Set<string>();
jest.mock('expo-file-system', () => ({
  Paths: { cache: '/cache' },
  File: class {
    uri: string;
    exists: boolean;
    constructor(...parts: string[]) {
      this.uri = 'file://' + parts.join('/');
      this.exists = mockOnDisk.has(parts[parts.length - 1]);
    }
  },
}));

import { getBundledDailyVerses } from '../src/services/dailyVersesService';
import { todayVerseForNotif, bannerVerseForSlot } from '../src/state/notifVerse';
import { todayBgPictureUri } from '../src/state/notifBackgroundImage';
import { nextOccurrence, pickDailyVariant } from '../src/state/reminderContent';
import { pickSequential } from '../src/state/backgroundPick';

const FIRST_LAUNCH_KEY = 'daily-verses:first-launch-date';
const MANIFEST_KEY = 'prayer-bg:manifest:v1';

// Six days, two segments each — the day index is what matters.
const verses = [1, 2, 3, 4, 5, 6].flatMap(day => (['morning', 'evening'] as const).map(segment => ({
  day, segment, reference: { full_reference: `Ref ${day} ${segment}` }, modernText: `Text ${day} ${segment}`,
})));

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

beforeEach(async () => {
  await AsyncStorage.clear();
  mockOnDisk.clear();
  (getBundledDailyVerses as jest.Mock).mockReturnValue(verses);
  await AsyncStorage.setItem(FIRST_LAUNCH_KEY, '2026-09-20');
});

describe('verse for the trigger day', () => {
  // 21:00 on day N: the 08:00 morning slot is past, so it is armed for N+1.
  const now = new Date(2026, 8, 24, 21, 0);

  it('a slot already past is armed for tomorrow and carries TOMORROW\'s verse', async () => {
    const at = nextOccurrence(8, 0, now);
    expect(ymd(at)).toBe('2026-09-25');
    expect((await todayVerseForNotif('en', 'morning', now))?.text).toBe('Text 5 morning');   // the card today
    expect((await todayVerseForNotif('en', 'morning', at))?.text).toBe('Text 6 morning');    // the card she will see under it
  });

  it('a slot still ahead today keeps today\'s verse', async () => {
    const at = nextOccurrence(22, 0, now);
    expect(ymd(at)).toBe('2026-09-24');
    expect(await todayVerseForNotif('en', 'evening', at)).toEqual(await todayVerseForNotif('en', 'evening', now));
  });

  it('the hourly banners walk the library from the fire day too', async () => {
    const at = nextOccurrence(8, 30, now);
    expect((await bannerVerseForSlot('en', 0, 'morning', now))?.text).toBe('Text 5 morning');
    expect((await bannerVerseForSlot('en', 0, 'morning', at))?.text).toBe('Text 6 morning');
  });

  it('the devotional-copy fallback rotates with the fire day as well', () => {
    expect(pickDailyVariant('morning', nextOccurrence(8, 0, now))).not.toBe(pickDailyVariant('morning', now));
  });
});

describe('background for the trigger day', () => {
  const list = ['a.jpg', 'b.jpg', 'c.jpg'];
  const today = new Date();
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const pick = (d: Date) => pickSequential(list, ymd(d)) as string;

  beforeEach(async () => {
    await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify({ version: 1, base_url: '', images: { morning: list, evening: [] } }));
  });

  it('points at tomorrow\'s pre-cached photo when the trigger fires tomorrow', async () => {
    mockOnDisk.add(pick(today)); mockOnDisk.add(pick(tomorrow));
    expect(pick(tomorrow)).not.toBe(pick(today));
    expect(await todayBgPictureUri('morning', tomorrow)).toBe(`file:///cache/prayer-bg2/morning/${pick(tomorrow)}`);
    expect(await todayBgPictureUri('morning')).toBe(`file:///cache/prayer-bg2/morning/${pick(today)}`);
  });

  it('falls back to today\'s cached photo when tomorrow\'s never landed — a day-stale photo beats the bundled frame', async () => {
    mockOnDisk.add(pick(today));
    expect(await todayBgPictureUri('morning', tomorrow)).toBe(`file:///cache/prayer-bg2/morning/${pick(today)}`);
  });

  it('is null with nothing on disk, so the caller uses the bundled asset', async () => {
    expect(await todayBgPictureUri('morning', tomorrow)).toBeNull();
    expect(await todayBgPictureUri('morning')).toBeNull();
  });
});
