// The hourly verse banners follow her onboarding answers (owner 2026-09-24):
// a reader who told us what she is carrying gets the mood-verse pools filtered
// to her season instead of the shared walk through the daily-verse library.
// These pin the four things that make it safe: the pool is hers (topics or
// mapped moods, never a stranger's), the pick is the walk's own deterministic
// spread, the bake reads the chapter cache ONLY (it also runs headless), and
// every miss falls through to the shared walk unchanged.
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../src/services/dailyVersesService', () => ({
  getCachedDailyVerses: jest.fn(async () => null),
  getBundledDailyVerses: jest.fn(() => []),
  getCachedHolidayVerses: jest.fn(async () => null),
}));
jest.mock('../src/constants/holidayCalendar', () => ({ holidayIdForYmd: () => null }));
// The warm is the only path allowed to fetch; the bake must never reach it.
jest.mock('../src/services/bibleService', () => ({
  ...jest.requireActual('../src/services/bibleService'),
  fetchChapter: jest.fn(),
}));

import { getBundledDailyVerses } from '../src/services/dailyVersesService';
import { chapterCacheKey, fetchChapter, type Chapter } from '../src/services/bibleService';
import { defaultEditionFor, editionById } from '../src/constants/editions';
import { seasonPool } from '../src/constants/lifeSeasons';
import { cardRefs, formatMoodRef, moodPool, resolveCardTextCached } from '../src/services/moodVerses';
import { joinVerseTexts, parseCoord } from '../src/services/moodVerseText';
import {
  HOURLY_SLOTS_PER_DAY, MIN_PERSONAL_ENTRIES, SEASON_MOODS,
  personalBannerEntries, personalBannerPick, personalBannerPlan, personalBannerVerse,
  readAnswers, readEditionId, warmPersonalBanners,
} from '../src/services/personalBanners';
import { bannerVerseForSlot } from '../src/state/notifVerse';
import type { MoodVerseEntry } from '../src/constants/moodVersesData';
import type { OnboardingAnswers } from '../src/state/OnboardingContext';
import type { Mood } from '../src/components/MoodEmoji';

const mockFetch = fetchChapter as jest.MockedFunction<typeof fetchChapter>;
const ANSWERS_KEY = 'onboarding:answers:v1';
const CURRENT_KEY = 'bible:current-translation:v1';
const PREF_KEY = 'bible:edition-by-lang:v1';
const FIRST_LAUNCH_KEY = 'daily-verses:first-launch-date';

// Installed on the 20th; 21:00 on the 24th is day index 4, the 25th is 5.
const NOW = new Date(2026, 8, 24, 21, 0);
const TOMORROW = new Date(2026, 8, 25, 8, 30);
const ELAPSED = 4;
const SLOTS = Array.from({ length: HOURLY_SLOTS_PER_DAY }, (_, i) => i);

// The shared library the walk falls back to: six days, two segments.
const dailyVerses = [1, 2, 3, 4, 5, 6].flatMap(day => (['morning', 'evening'] as const).map(segment => ({
  day, segment, reference: { full_reference: `Ref ${day} ${segment}` }, modernText: `Text ${day} ${segment}`,
})));

// A synthetic chapter reading "<slug> <ch>:<v>" per verse (Psalm 119 is 176 long).
const chapterOf = (slug: string, ch: number): Chapter => ({
  verses: Array.from({ length: 180 }, (_, i) => ({ verse: i + 1, text: `${slug} ${ch}:${i + 1}` })),
});
const headOf = (entry: MoodVerseEntry, editionId: string) => parseCoord(cardRefs(entry, editionById(editionId as never))[0])!;
async function plant(editionId: string, entry: MoodVerseEntry): Promise<void> {
  const { slug, chapter } = headOf(entry, editionId);
  await AsyncStorage.setItem(chapterCacheKey(editionId, slug, chapter), JSON.stringify(chapterOf(slug, chapter)));
}
const expectedText = (entry: MoodVerseEntry, editionId: string) =>
  joinVerseTexts(cardRefs(entry, editionById(editionId as never)).map(r => { const c = parseCoord(r)!; return `${c.slug} ${c.chapter}:${c.verse}`; }), editionId);
const moodOf = (entry: MoodVerseEntry): Mood => entry.id.slice(0, entry.id.lastIndexOf('-')) as Mood;
const setAnswers = (a: OnboardingAnswers) => AsyncStorage.setItem(ANSWERS_KEY, JSON.stringify(a));

const ANSWER_SETS: OnboardingAnswers[] = [
  ...Object.keys(SEASON_MOODS).map(t => ({ topics: [t] })),
  { topics: ['anxiety', 'sleep', 'faith'] },
  { topics: ['purpose'], goal: 'understand', age: '18-24' },
  { goal: 'peace' },
  { age: '65+' },
];

beforeEach(async () => {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(FIRST_LAUNCH_KEY, '2026-09-20');
  (getBundledDailyVerses as jest.Mock).mockReturnValue(dailyVerses);
  mockFetch.mockReset();
});

describe('her pool (personalBannerEntries)', () => {
  it('is empty without answers or a season signal', () => {
    expect(personalBannerEntries(null)).toEqual([]);
    expect(personalBannerEntries(undefined)).toEqual([]);
    expect(personalBannerEntries({})).toEqual([]);
    expect(personalBannerEntries({ bibleLevel: 'new', timeCommitment: 5 })).toEqual([]);
  });

  it('every entry is on her season, or from a mood her chip maps to; ≥ 30, distinct, never a multiple of the stride', () => {
    for (const answers of ANSWER_SETS) {
      const entries = personalBannerEntries(answers);
      const pool = new Set(seasonPool(answers));
      const moods = new Set((answers.topics ?? []).flatMap(t => SEASON_MOODS[t] ?? []));
      expect({ answers, n: entries.length >= MIN_PERSONAL_ENTRIES }).toEqual({ answers, n: true });
      expect(entries.length % 7).not.toBe(0);
      expect(new Set(entries.map(e => e.id)).size).toBe(entries.length);
      for (const e of entries) {
        expect({ answers, id: e.id, hers: pool.has(e.topic) || moods.has(moodOf(e)) }).toEqual({ answers, id: e.id, hers: true });
      }
    }
  });

  it('her strongest topic leads, core lines first within a topic', () => {
    const answers = { topics: ['anxiety'] };
    const entries = personalBannerEntries(answers);
    const rank = new Map(seasonPool(answers).map((id, i) => [id, i]));
    expect(entries[0].topic).toBe(seasonPool(answers)[0]);
    const onTopic = entries.filter(e => rank.has(e.topic));
    for (let i = 1; i < onTopic.length; i += 1) {
      const prev = onTopic[i - 1], cur = onTopic[i];
      expect(rank.get(cur.topic)!).toBeGreaterThanOrEqual(rank.get(prev.topic)!);
      if (cur.topic === prev.topic) expect(Number(prev.core)).toBeGreaterThanOrEqual(Number(cur.core));
    }
  });

  it('a thin topic match tops up from the moods her chip maps to, core first', () => {
    // Purpose's eight topics have few pool entries; faithful + happy fill in.
    const answers = { topics: ['purpose'] };
    const entries = personalBannerEntries(answers);
    const pool = new Set(seasonPool(answers));
    const onTopic = entries.filter(e => pool.has(e.topic)).length;
    expect(onTopic).toBeLessThan(MIN_PERSONAL_ENTRIES);
    expect(entries.length).toBeGreaterThanOrEqual(MIN_PERSONAL_ENTRIES);
    const topUp = entries.slice(onTopic);
    expect(topUp.length).toBeGreaterThan(0);
    expect(topUp[0].core).toBe(true);
    for (const e of topUp) expect(['faithful', 'happy']).toContain(moodOf(e));
  });

  it('goal or age alone with thin topics is not enough — the shared walk instead', () => {
    expect(personalBannerEntries({ goal: 'understand' })).toEqual([]);
    expect(personalBannerEntries({ age: '18-24' })).toEqual([]);
    expect(personalBannerEntries({ goal: 'peace' }).length).toBeGreaterThanOrEqual(MIN_PERSONAL_ENTRIES);
  });
});

describe('the pick (personalBannerPick)', () => {
  it('is null for an empty list', () => {
    expect(personalBannerPick([], 0, 0)).toBeNull();
  });

  it('is deterministic and gives the 15 slots of a day 15 different verses, none repeated back to back', () => {
    for (const answers of ANSWER_SETS) {
      const entries = personalBannerEntries(answers);
      for (let day = 0; day < 60; day += 1) {
        const picks = SLOTS.map(s => personalBannerPick(entries, day, s)!);
        expect(new Set(picks.map(p => p.id)).size).toBe(SLOTS.length);
        for (const s of SLOTS) expect(personalBannerPick(entries, day, s)).toBe(picks[s]);
      }
    }
  });

  it('advances every slot when the day rolls over', () => {
    const entries = personalBannerEntries({ topics: ['hope'] });
    for (const s of SLOTS) expect(personalBannerPick(entries, 1, s)).not.toBe(personalBannerPick(entries, 0, s));
  });
});

describe('the plan (personalBannerPlan)', () => {
  it('is today\'s and tomorrow\'s picks, distinct, at most 30', () => {
    for (const answers of ANSWER_SETS) {
      const entries = personalBannerEntries(answers);
      const plan = personalBannerPlan(answers, ELAPSED);
      const want = new Set([ELAPSED, ELAPSED + 1].flatMap(d => SLOTS.map(s => personalBannerPick(entries, d, s)!.id)));
      expect(plan.length).toBeLessThanOrEqual(2 * HOURLY_SLOTS_PER_DAY);
      expect(new Set(plan.map(e => e.id))).toEqual(want);
    }
    expect(personalBannerPlan(null, ELAPSED)).toEqual([]);
  });
});

describe('the cache-only text (resolveCardTextCached)', () => {
  const en = editionById('en');
  const entry = moodPool('angry').verses[0];   // James 1:19-20, two verses

  it('is null when the chapter is not on disk — and never fetches', async () => {
    expect(await resolveCardTextCached(entry, en)).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('is the joined, cleaned text when the row is there', async () => {
    await plant('en', entry);
    expect(await resolveCardTextCached(entry, en)).toBe(expectedText(entry, 'en'));
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('reads the edition\'s own numbering (Luther Psalms)', async () => {
    const shifted = moodPool('angry').verses.find(v => v.local?.de)!;
    await plant('de', shifted);
    expect(await resolveCardTextCached(shifted, editionById('de'))).toBe(expectedText(shifted, 'de'));
  });

  it('treats a poisoned row as not cached and drops it', async () => {
    const { slug, chapter } = headOf(entry, 'en');
    const key = chapterCacheKey('en', slug, chapter);
    await AsyncStorage.setItem(key, JSON.stringify({ oops: 1 }));
    expect(await resolveCardTextCached(entry, en)).toBeNull();
    expect(await AsyncStorage.getItem(key)).toBeNull();
  });
});

describe('the readers', () => {
  it('readAnswers tolerates a missing, malformed or foreign row and keeps only what the season needs', async () => {
    expect(await readAnswers()).toBeNull();
    await AsyncStorage.setItem(ANSWERS_KEY, '{not json');
    expect(await readAnswers()).toBeNull();
    await AsyncStorage.setItem(ANSWERS_KEY, '["anxiety"]');
    expect(await readAnswers()).toBeNull();
    await AsyncStorage.setItem(ANSWERS_KEY, JSON.stringify({ topics: ['anxiety', 3, null], goal: 'peace', age: 7, bibleLevel: 'new' }));
    expect(await readAnswers()).toEqual({ topics: ['anxiety'], goal: 'peace' });
  });

  it('readEditionId: the committed edition of the language, else her pick, else the default; null for an unknown language', async () => {
    expect(await readEditionId('en')).toBe(defaultEditionFor('en'));
    expect(await readEditionId('xx')).toBeNull();
    await AsyncStorage.setItem(CURRENT_KEY, 'en');
    expect(await readEditionId('en')).toBe('en');
    // Mid-switch: the committed edition is Spanish, her English pick is KJV.
    await AsyncStorage.setItem(CURRENT_KEY, 'es-bes');
    expect(await readEditionId('en')).toBe(defaultEditionFor('en'));
    await AsyncStorage.setItem(PREF_KEY, JSON.stringify({ en: 'en', es: 'es-bes' }));
    expect(await readEditionId('en')).toBe('en');
    expect(await readEditionId('es')).toBe('es-bes');
    await AsyncStorage.setItem(PREF_KEY, '{broken');
    expect(await readEditionId('pt')).toBe(defaultEditionFor('pt'));
  });
});

describe('bannerVerseForSlot — her season first, the shared walk behind it', () => {
  it('without answers: the shared walk, unchanged, and no fetch', async () => {
    expect((await bannerVerseForSlot('en', 0, 'morning', NOW))?.text).toBe('Text 5 morning');
    expect((await bannerVerseForSlot('en', 1, 'morning', NOW))?.text).toBe('Text 6 morning');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('with answers but nothing cached: the shared walk, and still no fetch', async () => {
    await setAnswers({ topics: ['anxiety'] });
    expect(await personalBannerVerse('en', ELAPSED, 0)).toBeNull();
    expect((await bannerVerseForSlot('en', 0, 'morning', NOW))?.text).toBe('Text 5 morning');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('with answers and the chapter cached: her verse, referenced in the edition she reads; other slots still fall back', async () => {
    const answers = { topics: ['anxiety'] };
    await setAnswers(answers);
    const editionId = defaultEditionFor('en');
    const entry = personalBannerPick(personalBannerEntries(answers), ELAPSED, 0)!;
    await plant(editionId, entry);
    const edition = editionById(editionId);
    expect(await bannerVerseForSlot('en', 0, 'morning', NOW)).toEqual({
      reference: formatMoodRef(edition, cardRefs(entry, edition)),
      text: expectedText(entry, editionId),
    });
    expect((await bannerVerseForSlot('en', 1, 'morning', NOW))?.text).toBe('Text 6 morning');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('reads the chapters of the edition she reads, not the language default', async () => {
    const answers = { topics: ['strength'] };
    await setAnswers(answers);
    await AsyncStorage.setItem(CURRENT_KEY, 'en');   // KJV, not the BSB default
    const entry = personalBannerPick(personalBannerEntries(answers), ELAPSED, 3)!;
    await plant(defaultEditionFor('en'), entry);
    expect((await bannerVerseForSlot('en', 3, 'morning', NOW))?.text).toBe('Text 2 morning');   // (4 + 21) % 6 → day 2
    await plant('en', entry);
    expect((await bannerVerseForSlot('en', 3, 'morning', NOW))?.text).toBe(expectedText(entry, 'en'));
  });
});

describe('warmPersonalBanners', () => {
  // The real fetchChapter writes the row it fetched; the mock does the same,
  // so a warmed chapter is what the bake then finds.
  const installCorpus = (failing = false) => mockFetch.mockImplementation(async (code, _base, slug, chapter) => {
    if (failing) throw new Error('offline');
    const data = chapterOf(slug, chapter);
    await AsyncStorage.setItem(chapterCacheKey(code, slug, chapter), JSON.stringify(data));
    return data;
  });

  it('does nothing for a reader without answers', async () => {
    installCorpus();
    await warmPersonalBanners('en', NOW);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('pulls exactly the plan\'s chapters for her edition — then every banner of today and tomorrow is hers', async () => {
    installCorpus();
    const answers = { topics: ['healing', 'hope'] };
    await setAnswers(answers);
    await AsyncStorage.setItem(CURRENT_KEY, 'en');
    await warmPersonalBanners('en', NOW);
    const plan = personalBannerPlan(answers, ELAPSED);
    expect(mockFetch).toHaveBeenCalledTimes(plan.length);
    expect(mockFetch.mock.calls.map(([code, , slug, ch]) => `${code}:${slug}:${ch}`))
      .toEqual(plan.map(e => { const h = headOf(e, 'en'); return `en:${h.slug}:${h.chapter}`; }));
    for (const [day, at] of [[ELAPSED, NOW], [ELAPSED + 1, TOMORROW]] as const) {
      for (const s of SLOTS) {
        const entry = personalBannerPick(personalBannerEntries(answers), day, s)!;
        expect((await bannerVerseForSlot('en', s, s < 7 ? 'morning' : 'evening', at))?.text).toBe(expectedText(entry, 'en'));
      }
    }
  });

  it('stops after six straight failures and never throws', async () => {
    installCorpus(true);
    await setAnswers({ topics: ['faith'] });
    await expect(warmPersonalBanners('en', NOW)).resolves.toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(6);
  });
});
