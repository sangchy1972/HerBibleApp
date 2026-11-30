jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  NativeModules: {},
}));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => store.get(k) ?? null),
      setItem: jest.fn(async (k: string, v: string) => { store.set(k, v); }),
      multiSet: jest.fn(async (pairs: [string, string][]) => {
        for (const [k, v] of pairs) store.set(k, v);
      }),
      clear: () => store.clear(),
    },
  };
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  NIGHT_AMBIENT_TRACKS,
  reflectionPairForDay,
  sleepFadeVolume,
} from '../src/constants/nightSanctuary';
import { BIBLE_AFFIRMATIONS, filterAffirmations } from '../src/constants/affirmations';
import { scaleComfortFont } from '../src/state/DisplayScaleContext';
import { MIN_FONT_SIZE } from '../src/constants/theme';
import {
  NOTIFICATION_SOUNDS,
  soundOptionFor,
} from '../src/constants/notificationSounds';
import {
  __setEdgeCountryForTest,
  deviceRegion,
  hydrateServerRegion,
} from '../src/services/deviceRegion';

describe('Night Sanctuary, Comfort Text, Affirmations, Sounds & Geo', () => {
  test('sleepFadeVolume fades linearly over final 15 seconds', () => {
    expect(sleepFadeVolume(60)).toBe(1);
    expect(sleepFadeVolume(15)).toBe(1);
    expect(sleepFadeVolume(7.5)).toBeCloseTo(0.5, 4);
    expect(sleepFadeVolume(0)).toBe(0);
    expect(sleepFadeVolume(-5)).toBe(0);
  });

  test('NIGHT_AMBIENT_TRACKS provides 1 free bundled track and 4 Premium R2 tracks', () => {
    const free = NIGHT_AMBIENT_TRACKS.filter(t => !t.premium);
    const prem = NIGHT_AMBIENT_TRACKS.filter(t => t.premium);
    expect(free).toHaveLength(1);
    expect(free[0].remoteUrl).toBeNull();
    expect(prem).toHaveLength(4);
    for (const t of prem) {
      expect(t.remoteUrl).toMatch(/^https:\/\/audio\.everlandapps\.com\/night\/v1\/ambient\/.+\.mp3$/);
    }
    expect(reflectionPairForDay(0)).toBeDefined();
    expect(reflectionPairForDay(-1)).toBeDefined();
  });

  test('scaleComfortFont scales 1.18x in comfort mode, respects maxCap and MIN_FONT_SIZE', () => {
    expect(scaleComfortFont(16, 'standard')).toBe(16);
    expect(scaleComfortFont(16, 'comfort')).toBe(18.9);
    expect(scaleComfortFont(22, 'comfort', 24)).toBe(24);
    expect(scaleComfortFont(10, 'standard')).toBe(MIN_FONT_SIZE);
  });

  test('BIBLE_AFFIRMATIONS has complete 7-language copy and category filtering', () => {
    const langs = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'de', 'fr'] as const;
    expect(BIBLE_AFFIRMATIONS.length).toBeGreaterThanOrEqual(12);
    for (const item of BIBLE_AFFIRMATIONS) {
      for (const l of langs) {
        expect(item.text[l].trim().length).toBeGreaterThan(8);
      }
    }
    expect(filterAffirmations('all')).toHaveLength(BIBLE_AFFIRMATIONS.length);
    expect(filterAffirmations('peace').every(a => a.category === 'peace')).toBe(true);
  });

  test('notification sounds map to distinct Android channel IDs', () => {
    const ids = new Set(NOTIFICATION_SOUNDS.map(s => s.androidChannelId));
    expect(ids.size).toBe(NOTIFICATION_SOUNDS.length);
    expect(soundOptionFor('harp_gentle').iosSound).toBe('notif_harp_gentle.caf');
    expect(soundOptionFor('default').androidRaw).toBeNull();
    expect(soundOptionFor('default').iosSound).toBe('default');
  });

  test('hydrateServerRegion caches edge country and overrides deviceRegion()', async () => {
    __setEdgeCountryForTest(null);
    (AsyncStorage as any).clear();
    const prevFetch = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: true,
      json: async () => ({ country: 'US' }),
    })) as unknown as typeof fetch;

    try {
      const code = await hydrateServerRegion(1_700_000_000_000);
      expect(code).toBe('US');
      expect(deviceRegion()).toBe('US');
    } finally {
      global.fetch = prevFetch;
      __setEdgeCountryForTest(null);
    }
  });
});
