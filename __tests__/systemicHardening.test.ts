// Regression suite for the systemic root-cause hardening pass:
//   - Stacked mystery card draws (C4: 10-set cap vs deferred draw)
//   - Cloud merge conflict resolution (H1 mood editedAt, H2 Gospels & Psalms
//     independent slots, M5 earliest prayer timestamp, C5/H10/M5 manifest keys)
//   - Account-switch module singleton resets (C7: journeyLog, overlayCardsPrefs,
//     verseCommentLikes)
//   - Weekly recap persona for brand-new users (M2: never mislabeled returningHeart)

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  INITIAL_CARD_PROGRESS,
  grantDrawsThrough,
  collectCard,
  parseCardProgress,
  pendingDrawCount,
  type CardProgressV1,
} from '../src/state/cardDraw';
import { BACKUP_KEYS, mergeSnapshots } from '../src/services/progressMerge';
import {
  recordJourneyEvent,
  hydrateJourney,
  getJourneyEntries,
  resetJourneyCache,
  __resetJourneyForTest,
} from '../src/state/journeyLog';
import {
  setOverlayCardsEnabled,
  hydrateOverlayCardsEnabled,
  getOverlayCardsEnabled,
  resetOverlayCardsCache,
} from '../src/state/overlayCardsPrefs';
import {
  toggleCommentLike,
  hydrateCommentLikes,
  getLikedIds,
  resetCommentLikesCache,
} from '../src/state/verseCommentLikes';
import { computeWeeklyStats, type WeekInput } from '../src/services/weeklyRecap';

const j = (v: unknown) => JSON.stringify(v);

describe('C4: stacked mystery card draws never lose cards', () => {
  test('playing past a deferred draw banks both draws and spends them one by one', () => {
    let p: CardProgressV1 = { ...INITIAL_CARD_PROGRESS, collected: [] };
    p = grantDrawsThrough(p, 3, 3, 130);
    expect(p.pendingDraw).toBe(true);
    expect(pendingDrawCount(p)).toBe(1);
    expect(p.pendingDraws).toBeUndefined(); // single draw keeps legacy shape

    // User backs out of Set 3 draw and plays Sets 4, 5, 6 under the 10-set cap
    p = grantDrawsThrough(p, 6, 3, 130);
    expect(p.pendingDraw).toBe(true);
    expect(pendingDrawCount(p)).toBe(2);
    expect(p.pendingDraws).toBe(2);

    // Round-trip serialization preserves stacked count
    expect(parseCardProgress(JSON.stringify(p))).toEqual(p);

    // Collecting 1st card leaves 1 draw still owed
    p = collectCard(p, 'card-a');
    expect(p.pendingDraw).toBe(true);
    expect(pendingDrawCount(p)).toBe(1);
    expect(p.pendingDraws).toBeUndefined();

    // Collecting 2nd card clears pendingDraw cleanly
    p = collectCard(p, 'card-b');
    expect(p.pendingDraw).toBe(false);
    expect(pendingDrawCount(p)).toBe(0);
    expect(p.collected).toEqual(['card-a', 'card-b']);
  });
});

describe('H1 / H2 / C5 / M5: cloud merge conflict resolution & manifest completeness', () => {
  test('gospels-psalms merges morning and evening independently within the same round and preserves same-day completion', () => {
    const local = {
      'gospels-psalms:progress:v2': j({
        v: 2,
        round: 1,
        morning: { day: 20, completedYmd: null, lastDoneYmd: '2026-12-05' },
        evening: { day: 10, completedYmd: null, lastDoneYmd: '2026-12-04' },
      }),
    };
    const remote = {
      'gospels-psalms:progress:v2': j({
        v: 2,
        round: 1,
        morning: { day: 20, completedYmd: '2026-12-06', lastDoneYmd: '2026-12-06' },
        evening: { day: 18, completedYmd: '2026-12-06', lastDoneYmd: '2026-12-06' },
      }),
    };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['gospels-psalms:progress:v2']);
    expect(out.round).toBe(1);
    expect(out.morning).toEqual({ day: 20, completedYmd: '2026-12-06', lastDoneYmd: '2026-12-06' });
    expect(out.evening).toEqual({ day: 18, completedYmd: '2026-12-06', lastDoneYmd: '2026-12-06' });
  });

  test('prayer records keep the EARLIEST completion timestamp across devices (protects earlyBirdStreak)', () => {
    const local = {
      'prayer:records:v1': j({ '2026-12-06': { m: true, e: false, mAt: '2026-12-06T22:15:00.000Z' } }),
    };
    const remote = {
      'prayer:records:v1': j({ '2026-12-06': { m: true, e: true, mAt: '2026-12-06T07:30:00.000Z', eAt: '2026-12-06T19:00:00.000Z' } }),
    };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['prayer:records:v1']);
    expect(out['2026-12-06'].mAt).toBe('2026-12-06T07:30:00.000Z');
    expect(out['2026-12-06'].eAt).toBe('2026-12-06T19:00:00.000Z');
  });

  test('mood merge preserves same-mood note edits via editedAt and non-empty note tie-breaker', () => {
    const local = {
      'mood:v2': j({
        entries: { '2026-12-06': { mood: 'calm', at: 1000 } },
        lastShownAt: 1000,
      }),
    };
    const remote = {
      'mood:v2': j({
        entries: { '2026-12-06': { mood: 'calm', note: 'Peaceful morning', at: 1000, editedAt: 2000 } },
        lastShownAt: 1000,
      }),
    };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['mood:v2']);
    expect(out.entries['2026-12-06'].note).toBe('Peaceful morning');
  });

  test('premium state merges taste pass and monthly grace quota across devices', () => {
    const local = {
      'premium:state:v1': j({
        tasteClaimedAt: 1000,
        tasteExpiresAt: 2000,
        tasteExpiredPromptDone: false,
        graceMonth: '2026-12',
        graceUsedCount: 1,
      }),
    };
    const remote = {
      'premium:state:v1': j({
        tasteClaimedAt: 0,
        tasteExpiresAt: 0,
        tasteExpiredPromptDone: true,
        graceMonth: '2026-12',
        graceUsedCount: 2,
      }),
    };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['premium:state:v1']);
    expect(out).toEqual({
      tasteClaimedAt: 1000,
      tasteExpiresAt: 2000,
      tasteExpiredPromptDone: true,
      graceMonth: '2026-12',
      graceUsedCount: 2,
    });
  });

  test('quiz:cards:v1 merges stacked pendingDraws with max', () => {
    const local = {
      'quiz:cards:v1': j({ v: 1, collected: ['a'], drawsTaken: 1, pendingDraw: true, grantedThroughSets: 6 }),
    };
    const remote = {
      'quiz:cards:v1': j({ v: 1, collected: ['b'], drawsTaken: 1, pendingDraw: true, pendingDraws: 2, grantedThroughSets: 9 }),
    };
    const out = JSON.parse(mergeSnapshots(local, remote).merged['quiz:cards:v1']);
    expect(out.collected.sort()).toEqual(['a', 'b']);
    expect(out.pendingDraw).toBe(true);
    expect(out.pendingDraws).toBe(2);
    expect(out.grantedThroughSets).toBe(9);
  });

  test('manifest includes all required progress & preference keys', () => {
    for (const key of [
      'premium:state:v1',
      'prayerMilestones:seen:v1',
      'achievements:schema',
      'display:scaleMode:v1',
      'notif:sound:v1',
      'bible:parallel:v1',
      'overlayCards:enabled:v1',
    ]) {
      expect(BACKUP_KEYS).toContain(key);
    }
  });
});

describe('C7: module singleton caches reset cleanly on account switch', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    __resetJourneyForTest();
    resetOverlayCardsCache();
    resetCommentLikesCache();
  });

  test('journeyLog does not leak Account A entries into Account B after resetJourneyCache', async () => {
    recordJourneyEvent({ id: 'plan:accountA', kind: 'plan', at: 1000, slug: 'accountA' });
    await new Promise(r => setTimeout(r, 20));
    expect(getJourneyEntries().map(e => e.id)).toEqual(['plan:accountA']);

    // Simulate restoreReplace writing Account B's disk snapshot + resetting caches
    await AsyncStorage.setItem('journey:v1', j({ v: 1, entries: [{ id: 'plan:accountB', kind: 'plan', at: 2000, slug: 'accountB' }] }));
    resetJourneyCache();
    await hydrateJourney();
    expect(getJourneyEntries().map(e => e.id)).toEqual(['plan:accountB']);
  });

  test('overlayCardsPrefs re-reads Account B preference after resetOverlayCardsCache', async () => {
    setOverlayCardsEnabled(false);
    expect(getOverlayCardsEnabled()).toBe(false);

    await AsyncStorage.setItem('overlayCards:enabled:v1', '1');
    resetOverlayCardsCache();
    await hydrateOverlayCardsEnabled();
    expect(getOverlayCardsEnabled()).toBe(true);
  });

  test('verseCommentLikes re-reads Account B likes after resetCommentLikesCache', async () => {
    toggleCommentLike('2026-12-06', 'morning', 42);
    expect(getLikedIds('2026-12-06', 'morning').has(42)).toBe(true);

    await AsyncStorage.removeItem('verseCommentLikes:v1');
    resetCommentLikesCache();
    await hydrateCommentLikes();
    expect(getLikedIds('2026-12-06', 'morning').size).toBe(0);
  });
});

describe('M2: weekly recap does not label brand-new users as returningHeart', () => {
  test('new user installed inside covered week gets her earned persona instead of returningHeart', () => {
    const input: WeekInput = {
      prayerRecords: {
        '2026-09-01': { m: true, e: false },
        '2026-09-02': { m: true, e: false },
        '2026-09-03': { m: true, e: false },
        '2026-09-04': { m: true, e: false },
      },
      activityDates: new Set(['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-04']),
      quizDays: [],
      chapterCounts: {},
      firstLaunchYmd: '2026-09-01',
    };
    const stats = computeWeeklyStats(input, '2026-09-06');
    expect(stats.persona).toBe('sunriseKeeper');

    // Whereas a veteran user who existed before the previous week DOES get returningHeart
    const veteranStats = computeWeeklyStats({ ...input, firstLaunchYmd: '2026-08-01' }, '2026-09-06');
    expect(veteranStats.persona).toBe('returningHeart');
  });
});
