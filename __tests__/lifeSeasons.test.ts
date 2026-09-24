import { SEASON_TOPICS, GOAL_TOPICS, AGE_TOPICS, seasonTopicIds, seasonPool, hasSeasonSignal } from '../src/constants/lifeSeasons';
import { TOPICS_INDEX, GUIDED_TOPICS, featuredTopicIds } from '../src/constants/topics';

const IDS = new Set(TOPICS_INDEX.map(t => t.id));
const GUIDED = new Set(GUIDED_TOPICS.map(t => t.id));

describe('life seasons → TouchPoints topics (owner 2026-09-24)', () => {
  it('every mapped id is a real, guided topic', () => {
    for (const table of [SEASON_TOPICS, GOAL_TOPICS, AGE_TOPICS]) {
      for (const [k, ids] of Object.entries(table)) {
        for (const id of ids) {
          expect({ k, id, exists: IDS.has(id) }).toEqual({ k, id, exists: true });
          expect({ k, id, guided: GUIDED.has(id) }).toEqual({ k, id, guided: true });
        }
      }
    }
  });

  it('covers every onboarding chip, goal and age band', () => {
    expect(Object.keys(SEASON_TOPICS).sort()).toEqual(['anxiety', 'belonging', 'faith', 'family', 'gratitude', 'healing', 'hope', 'identity', 'marriage', 'purpose', 'sleep', 'strength']);
    expect(Object.keys(GOAL_TOPICS).sort()).toEqual(['closer', 'habit', 'hope', 'peace', 'understand']);
    expect(Object.keys(AGE_TOPICS)).toEqual(['18-24', '25-34', '35-49', '50-64', '65+']);
  });

  it('no answers → the shared daily deal, unchanged', () => {
    expect(seasonTopicIds(undefined, 100)).toEqual(featuredTopicIds(100));
    expect(seasonTopicIds({}, 100)).toEqual(featuredTopicIds(100));
    expect(hasSeasonSignal({})).toBe(false);
    expect(hasSeasonSignal({ topics: ['anxiety'] })).toBe(true);
  });

  it('answers → nine unique chips drawn from her pool first, rotating daily', () => {
    const answers = { topics: ['anxiety', 'family'], goal: 'peace', age: '35-49' };
    const pool = seasonPool(answers);
    expect(pool[0]).toBe('worry');
    expect(new Set(pool).size).toBe(pool.length);
    const a = seasonTopicIds(answers, 100);
    const b = seasonTopicIds(answers, 101);
    expect(a).toHaveLength(9);
    expect(new Set(a).size).toBe(9);
    expect(a.every(id => pool.includes(id))).toBe(true);
    expect(a).not.toEqual(b);
  });

  it('a short pool is topped up from the shared deal to nine', () => {
    const out = seasonTopicIds({ age: '65+' }, 7);
    expect(out).toHaveLength(9);
    expect(new Set(out).size).toBe(9);
    expect(out.slice(0, 4)).toEqual(expect.arrayContaining(AGE_TOPICS['65+'] as string[]));
  });
});
