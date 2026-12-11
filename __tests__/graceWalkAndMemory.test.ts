jest.mock('../src/services/firebase', () => ({ logEvent: jest.fn(), recordError: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  buildRebuildStep,
  computeMemoryScore,
  MEMORY_PASS_SCORE,
} from '../src/services/scriptureMemory';
import {
  GRACE_WALK_PROMPT_COUNT,
  getTodayGracePrompt,
} from '../src/constants/graceWalk';
import {
  GRACE_WALK_KEYS_KEY,
  MEMORY_LEVELS_KEY,
  countCompletedStages,
  emptyGraceWalkDay,
  incrementGraceWalkKeys,
  loadGraceWalkKeys,
  loadMemoryUnlockedLevels,
  markGraceWalkMemoryDone,
  nextActiveStage,
  unlockMemoryLevelForRef,
} from '../src/services/graceWalkStorage';
import { __resetStorageBudgetForTest } from '../src/services/storageBudget';
import type { UILanguageCode } from '../src/state/UILanguageContext';

describe('Scripture Memory Level 2 rebuild & scoring', () => {
  it('splits Latin verses into 4-6 natural phrase chunks and shuffles them out of order', () => {
    const verse = 'Cast all your anxiety on him because he cares for you.';
    const step = buildRebuildStep(verse, 'seed-1');
    expect(step.expected.length).toBeGreaterThanOrEqual(4);
    expect(step.expected.length).toBeLessThanOrEqual(6);
    expect(step.expected.map(c => c.text).join(' ')).toBe(verse);
    expect(step.shuffled.length).toBe(step.expected.length);
    // Shuffled must not match original order
    expect(step.shuffled.every((c, idx) => c.order === idx)).toBe(false);
    // Deterministic for same seed
    const repeat = buildRebuildStep(verse, 'seed-1');
    expect(repeat.shuffled.map(c => c.id)).toEqual(step.shuffled.map(c => c.id));
  });

  it('splits CJK verses cleanly on clause punctuation or balanced phrases', () => {
    const zh = '你们要将一切的忧虑卸给神，因为他顾念你们。';
    const step = buildRebuildStep(zh, 'seed-zh');
    expect(step.expected.length).toBeGreaterThanOrEqual(3);
    expect(step.expected.length).toBeLessThanOrEqual(6);
    expect(step.expected.map(c => c.text).join('')).toBe(zh);
    expect(step.shuffled.every((c, idx) => c.order === idx)).toBe(false);
  });

  it('handles very short and empty verses safely without throwing', () => {
    expect(buildRebuildStep('', 'empty').expected).toEqual([]);
    const shortStep = buildRebuildStep('Jesus wept.', 'short');
    expect(shortStep.expected.length).toBe(2);
    expect(shortStep.shuffled.map(c => c.order)).toEqual([1, 0]);
  });

  it('computes fair score percentages with 80% threshold', () => {
    expect(MEMORY_PASS_SCORE).toBe(80);
    expect(computeMemoryScore(4, 0)).toBe(100);
    expect(computeMemoryScore(4, 1)).toBeGreaterThanOrEqual(80);
    expect(computeMemoryScore(4, 2)).toBeGreaterThanOrEqual(80);
    expect(computeMemoryScore(4, 3)).toBeLessThan(80);
    expect(computeMemoryScore(6, 0)).toBe(100);
    expect(computeMemoryScore(6, 20)).toBeGreaterThanOrEqual(35);
  });
});

describe('Daily Grace Walk prompts & progression state', () => {
  const langs: UILanguageCode[] = ['en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'de', 'fr'];

  it('provides 14 complete prompts across all 7 UI languages with zero emojis', () => {
    expect(GRACE_WALK_PROMPT_COUNT).toBe(14);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✦✨]/u;
    for (let day = 1; day <= 14; day++) {
      const date = new Date(2026, 0, day);
      for (const lang of langs) {
        const prompt = getTodayGracePrompt(lang, date);
        expect(prompt.worries.length).toBe(6);
        expect(prompt.words.length).toBe(6);
        expect(prompt.verse.length).toBeGreaterThan(8);
        expect(prompt.ref.length).toBeGreaterThan(3);
        expect(emojiRe.test(prompt.verse)).toBe(false);
        expect(prompt.worries.some(w => emojiRe.test(w))).toBe(false);
        expect(prompt.words.some(w => emojiRe.test(w))).toBe(false);
      }
    }
  });

  it('tracks 4-stage completion counts and next active stage cleanly', () => {
    const s0 = emptyGraceWalkDay('2026-12-06');
    expect(countCompletedStages(s0)).toBe(0);
    expect(nextActiveStage(s0)).toBe(1);

    const s1 = { ...s0, prayerLit: true };
    expect(countCompletedStages(s1)).toBe(1);
    expect(nextActiveStage(s1)).toBe(2);

    const s2 = { ...s1, releaseDone: true, claimedWords: ['Beloved'] };
    expect(countCompletedStages(s2)).toBe(2);
    expect(nextActiveStage(s2)).toBe(3);

    const s3 = { ...s2, memoryDone: true, memoryBestScore: 92 };
    expect(countCompletedStages(s3)).toBe(3);
    expect(nextActiveStage(s3)).toBe(4);

    const s4 = { ...s3, sealDone: true };
    expect(countCompletedStages(s4)).toBe(4);
    expect(nextActiveStage(s4)).toBe('done');
  });

  it('persists golden keys and unlocked memory levels via setItemCritical with cache-drop retry', async () => {
    const store = (AsyncStorage as typeof AsyncStorage & { __store: Map<string, string> }).__store;
    store.clear();
    __resetStorageBudgetForTest();

    // Normal writes persist keys and monotonic level unlocks
    expect(await incrementGraceWalkKeys(2)).toBe(2);
    expect(await loadGraceWalkKeys()).toBe(2);
    expect(store.get(GRACE_WALK_KEYS_KEY)).toBe('2');

    await unlockMemoryLevelForRef('Psalm 46:5', 3);
    await unlockMemoryLevelForRef('Psalm 46:5', 2); // never downgrades
    const levels = await loadMemoryUnlockedLevels();
    expect(levels['psalm 46:5']).toBe(3);
    expect(JSON.parse(store.get(MEMORY_LEVELS_KEY) as string)).toEqual({ 'psalm 46:5': 3 });

    // Simulated full-storage first failure drops re-fetchable cache and succeeds on retry
    store.set('lexicon:kjv:v1:psalms:46', 'cached-blob');
    const origSet = AsyncStorage.setItem;
    let shouldFailOnce = true;
    jest.spyOn(AsyncStorage, 'setItem').mockImplementation(async (k, v) => {
      if (shouldFailOnce) {
        shouldFailOnce = false;
        throw new Error('SQLITE_FULL');
      }
      return origSet(k, v);
    });

    const res = await markGraceWalkMemoryDone(92, '2026-12-06');
    expect(res.awardedKey).toBe(true);
    expect(await loadGraceWalkKeys()).toBe(3);
    expect(store.has('lexicon:kjv:v1:psalms:46')).toBe(false);
    jest.restoreAllMocks();
  });
});
