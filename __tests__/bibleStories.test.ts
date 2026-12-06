import {
  BIBLE_STORIES_CATALOG,
  bedtimeStoryForDay,
  bibleStoryCoverUrl,
  bibleStoryForChapter,
  bibleStoryJsonUrl,
  fallbackEpisode1,
  getBibleStoryMeta,
} from '../src/constants/bibleStoriesCatalog';
import { BOOK_CODE_TO_SLUG } from '../src/constants/bibleBookCode';
import { evaluateAchievements, type EvaluatorSnapshot } from '../src/services/achievementsEvaluator';

const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'de', 'fr'] as const;

const BASE_SNAPSHOT: EvaluatorSnapshot = {
  currentPrayerStreak: 0,
  totalPrayerCompleteDays: 0,
  prayerEver: false,
  prayerDoneToday: false,
  earlyBirdStreak: 0,
  chaptersRead: 0,
  readPercent: 0,
  readingStreak: 0,
  bookCompletedToday: false,
  noteAddedToday: false,
  highlightAddedToday: false,
  notesCount: 0,
  highlightsCount: 0,
  distinctHighlightedBooks: 0,
  booksRead: 0,
  planCount: 0,
  planRecentDates: [],
  hasRepeatedPlan: false,
  storiesRead: 0,
  shareCount: 0,
  daysSinceFirstLaunch: 0,
  activeDaysTotal: 0,
  isAnniversaryToday: false,
  earnedIds: [],
};

describe('Bible Stories Season 1 catalog & achievements', () => {
  test('contains all 12 episodes with unique ids, 7-language titles, and CDN URLs', () => {
    expect(BIBLE_STORIES_CATALOG).toHaveLength(12);
    const ids = new Set(BIBLE_STORIES_CATALOG.map(e => e.id));
    expect(ids.size).toBe(12);
    for (const ep of BIBLE_STORIES_CATALOG) {
      for (const lang of LANGS) {
        expect(ep.title[lang].trim().length).toBeGreaterThan(0);
      }
      expect(bibleStoryCoverUrl(ep.id)).toContain(`/bible-stories/v1/covers/${ep.id}.webp`);
      expect(bibleStoryJsonUrl('en', ep.id)).toContain(`/bible-stories/v1/en/${ep.id}.json`);
      expect(getBibleStoryMeta(ep.id)?.episodeNumber).toBe(ep.episodeNumber);
    }
  });

  test('chapter ribbon matches by both bookSlug and USFM bookCode', () => {
    expect(bibleStoryForChapter('genesis', 16)?.id).toBe('ep01-hagar');
    expect(bibleStoryForChapter('GEN', 16)?.id).toBe('ep01-hagar');
    expect(bibleStoryForChapter('i-samuel', 1)?.id).toBe('ep03-hannah');
    expect(bibleStoryForChapter('1SA', 1)?.id).toBe('ep03-hannah');
    expect(bibleStoryForChapter('i-kings', 19)?.id).toBe('ep09-elijah-whisper');
    expect(bibleStoryForChapter('1KI', 19)?.id).toBe('ep09-elijah-whisper');
    expect(bibleStoryForChapter('PSA', 23)?.id).toBe('ep11-good-shepherd');
    expect(bibleStoryForChapter('genesis', 1)).toBeUndefined();
  });

  test('every episode bookSlug matches canonical BOOK_CODE_TO_SLUG[bookCode]', () => {
    for (const ep of BIBLE_STORIES_CATALOG) {
      expect(ep.bookSlug).toBe(BOOK_CODE_TO_SLUG[ep.bookCode]);
    }
  });

  test('bedtimeStoryForDay cycles deterministically and never returns undefined', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 12; d++) {
      const ep = bedtimeStoryForDay(d);
      expect(ep.id).toBeTruthy();
      seen.add(ep.id);
    }
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });

  test('offline fallback for Episode 1 has 3 acts, key verse, and prayer', () => {
    for (const lang of ['en', 'zh-Hans', 'zh-Hant'] as const) {
      const ep = fallbackEpisode1(lang);
      expect(ep.acts).toHaveLength(3);
      expect(ep.keyVerse.text.trim().length).toBeGreaterThan(10);
      expect(ep.prayer.body.trim().length).toBeGreaterThan(10);
    }
  });

  test('story.first and story.season1 achievements fire at 1 and 12 episodes', () => {
    expect(evaluateAchievements({ ...BASE_SNAPSHOT, storiesRead: 0 }).earnedIds).not.toContain('story.first');
    const one = evaluateAchievements({ ...BASE_SNAPSHOT, storiesRead: 1 }).earnedIds;
    expect(one).toContain('story.first');
    expect(one).not.toContain('story.season1');
    const twelve = evaluateAchievements({ ...BASE_SNAPSHOT, storiesRead: 12 }).earnedIds;
    expect(twelve).toContain('story.first');
    expect(twelve).toContain('story.season1');
  });
});
