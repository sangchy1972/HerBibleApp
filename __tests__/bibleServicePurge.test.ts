// Every CORPUS_COMMIT bump re-keys the Bible cache (chapters, indexes,
// download state, commentary) under a new tag and used to abandon the old rows
// for good — 5–8 MB per downloaded edition on a 50 MB store, and `bible:ch:`
// is outside storageBudget's self-heal on purpose (review 2026-09-24). The
// sweep drops rows under any OTHER tag and nothing else, and runs once per
// process.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CORPUS_COMMIT } from '../src/constants/corpus';
import { purgeStaleBibleCache } from '../src/services/bibleService';

const TAG = CORPUS_COMMIT.slice(0, 7);
const OLD = '0000000';   // no real commit hashes to this

describe('purgeStaleBibleCache', () => {
  beforeEach(async () => { await AsyncStorage.clear(); });

  it('removes rows under a superseded tag, keeps the current tag and unrelated keys, and runs once', async () => {
    const keep = [
      `bible:ch:${TAG}:kjv:genesis:1`,
      `bible:idx:${TAG}:kjv`,
      `bible:dl:${TAG}:kjv`,
      `bible:commentary:${TAG}:en:genesis:1`,
      'lexicon:v1:h1', 'quiz:progress:v1', 'activity:dates',
      `bible:audio:${OLD}:x`,   // a bible: family the sweep does not own
    ];
    const stale = [
      `bible:ch:${OLD}:kjv:genesis:1`,
      `bible:ch:${OLD}:es-bes:john:3`,
      `bible:idx:${OLD}:kjv`,
      `bible:dl:${OLD}:kjv`,
      `bible:commentary:${OLD}:en:genesis:1`,
    ];
    // Past one removal chunk of 100, so the loop is exercised.
    for (let i = 1; i <= 230; i++) stale.push(`bible:ch:${OLD}:kjv:psalms:${i}`);
    await AsyncStorage.multiSet([...keep, ...stale].map(k => [k, '{}'] as [string, string]));

    expect(await purgeStaleBibleCache()).toBe(stale.length);
    const left = new Set(await AsyncStorage.getAllKeys());
    for (const k of keep) expect(left.has(k)).toBe(true);
    for (const k of stale) expect(left.has(k)).toBe(false);

    // Once per process: a second call touches nothing.
    await AsyncStorage.setItem(`bible:ch:${OLD}:kjv:exodus:1`, '{}');
    expect(await purgeStaleBibleCache()).toBe(0);
    expect(await AsyncStorage.getItem(`bible:ch:${OLD}:kjv:exodus:1`)).toBe('{}');
  });
});
