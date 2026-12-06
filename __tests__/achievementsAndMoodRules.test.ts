import { evaluateAchievements, type EvaluatorSnapshot } from '../src/services/achievementsEvaluator';
import { buildBibleReadingMap } from '../src/services/bibleReadingMap';
import { CANONICAL_BOOK_SLUGS, chaptersInBook } from '../src/constants/bibleBookNames';
import { ACHIEVEMENTS } from '../src/constants/achievements';

const BASE: EvaluatorSnapshot = {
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

describe('Achievement grant rules integrity', () => {
  test('every achievement has a unique id and all 7 language translations', () => {
    const ids = new Set(ACHIEVEMENTS.map(a => a.id));
    expect(ids.size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      for (const lang of ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'de', 'fr'] as const) {
        expect(a.name[lang]?.trim().length).toBeGreaterThan(0);
        expect(a.rule[lang]?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  test('booksCompleted requires EVERY chapter of a book (touching 10 books with 1 chapter each != 10 completed books)', () => {
    // Multi-chapter books: 1 chapter each → 10 touched, 0 completed
    const multiBooks = CANONICAL_BOOK_SLUGS.filter(s => chaptersInBook(s) > 1).slice(0, 10);
    const partial = new Set(multiBooks.map(slug => `${slug}:1`));
    const partialMap = buildBibleReadingMap(partial);
    expect(partialMap.overall.booksTouched).toBe(10);
    expect(partialMap.overall.booksCompleted).toBe(0);
    expect(evaluateAchievements({ ...BASE, booksRead: partialMap.overall.booksCompleted }).earnedIds).not.toContain('scripture.books10');

    // Completing all chapters of 10 books earns scripture.books10
    const complete10 = new Set<string>();
    for (const slug of CANONICAL_BOOK_SLUGS.slice(0, 10)) {
      const chCount = chaptersInBook(slug);
      for (let c = 1; c <= chCount; c++) complete10.add(`${slug}:${c}`);
    }
    const doneMap = buildBibleReadingMap(complete10);
    expect(doneMap.overall.booksCompleted).toBe(10);
    expect(evaluateAchievements({ ...BASE, booksRead: doneMap.overall.booksCompleted }).earnedIds).toContain('scripture.books10');
  });

  test('plan.deepRoots fires only when hasRepeatedPlan is true', () => {
    expect(evaluateAchievements({ ...BASE, planCount: 1, hasRepeatedPlan: false }).earnedIds).not.toContain('plan.deepRoots');
    expect(evaluateAchievements({ ...BASE, planCount: 1, hasRepeatedPlan: true }).earnedIds).toContain('plan.deepRoots');
  });

  test('milestone.triple accepts note OR highlight as third leg alongside prayer + reading', () => {
    expect(evaluateAchievements({ ...BASE, prayerDoneToday: true, bookCompletedToday: true }).earnedIds).not.toContain('milestone.triple');
    expect(evaluateAchievements({ ...BASE, prayerDoneToday: true, bookCompletedToday: true, noteAddedToday: true }).earnedIds).toContain('milestone.triple');
    expect(evaluateAchievements({ ...BASE, prayerDoneToday: true, bookCompletedToday: true, highlightAddedToday: true }).earnedIds).toContain('milestone.triple');
  });

  test('milestone.crown unions historically earned legendary badges with newly passing ones', () => {
    const earned = evaluateAchievements({
      ...BASE,
      earnedIds: ['scripture.read100', 'prayer.streak365'],
      planCount: 30,
    }).earnedIds;
    expect(earned).toContain('plan.count30');
    expect(earned).toContain('milestone.crown');
  });

  test('modulo note/highlight badges trigger at multiples up to cap and uncapped at 100', () => {
    expect(evaluateAchievements({ ...BASE, notesCount: 9 }).earnedIds).not.toContain('note.count10');
    expect(evaluateAchievements({ ...BASE, notesCount: 10 }).earnedIds).toContain('note.count10');
    expect(evaluateAchievements({ ...BASE, notesCount: 110 }).earnedIds).not.toContain('note.count10');
    expect(evaluateAchievements({ ...BASE, notesCount: 100 }).earnedIds).toContain('note.count100');
    expect(evaluateAchievements({ ...BASE, notesCount: 200 }).earnedIds).toContain('note.count100');
  });

  test('milestone.fullYear requires BOTH 365 days since launch AND >= 300 active days', () => {
    expect(evaluateAchievements({ ...BASE, daysSinceFirstLaunch: 365, activeDaysTotal: 299 }).earnedIds).not.toContain('milestone.fullYear');
    expect(evaluateAchievements({ ...BASE, daysSinceFirstLaunch: 364, activeDaysTotal: 350 }).earnedIds).not.toContain('milestone.fullYear');
    expect(evaluateAchievements({ ...BASE, daysSinceFirstLaunch: 365, activeDaysTotal: 300 }).earnedIds).toContain('milestone.fullYear');
  });
});
