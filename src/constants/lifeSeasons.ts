import type { OnboardingAnswers } from '../state/OnboardingContext';
import { GUIDED_TOPICS, featuredTopicIds } from './topics';

// "For your season" (owner 2026-09-24): the onboarding questionnaire already
// asks what she is carrying (topics), why she came (goal) and her age, and
// planRecommendations turns that into plans — but the TouchPoints home card
// still dealt the same daily window of topics to everyone. This maps the same
// answers onto the 161 topic pages, so the chips speak to HER season. Every
// id below must exist in TOPICS_INDEX and be guided (lifeSeasons.test).

/** Onboarding topic chip → TouchPoints topic ids, strongest first. */
export const SEASON_TOPICS: Record<string, readonly string[]> = {
  anxiety:   ['worry', 'fear', 'peace', 'trust', 'safety', 'rest', 'protection', 'thoughts'],
  hope:      ['hope', 'promises', 'encouragement', 'patience', 'overcoming', 'light', 'joy', 'eternal-life'],
  gratitude: ['gratitude', 'praise', 'joy', 'blessing', 'contentment', 'worship', 'singing', 'receiving'],
  family:    ['family', 'children', 'love', 'patience', 'gentleness', 'faithfulness', 'relationships', 'neighbor'],
  marriage:  ['marriage', 'love', 'faithfulness', 'forgiveness', 'patience', 'reconciliation', 'relationships', 'honesty'],
  belonging: ['community', 'friendship', 'church', 'love', 'nearness', 'comforter', 'compassion', 'the-father'],
  strength:  ['strength', 'courage', 'weakness', 'rest', 'overcoming', 'equipment', 'faithfulness', 'protection'],
  healing:   ['healing', 'forgiveness', 'sickness', 'sadness', 'suffering', 'comforter', 'mercy', 'grace'],
  identity:  ['valuable', 'beauty', 'love', 'grace', 'soul', 'heart', 'transformation', 'rebirth'],
  purpose:   ['calling', 'work', 'serving', 'planning', 'following', 'fruitfulness', 'giving', 'wisdom'],
  faith:     ['faith', 'trust', 'prayer', 'the-word', 'seeking', 'obedience', 'holy-spirit', 'jesus'],
  sleep:     ['rest', 'peace', 'sabbath', 'safety', 'trust', 'worry', 'comforter', 'protection'],
};

/** Why she came (goal) → a few topics; broader than a chip, so it comes second. */
export const GOAL_TOPICS: Record<string, readonly string[]> = {
  closer:     ['nearness', 'prayer', 'seeking', 'the-father'],
  peace:      ['peace', 'rest', 'worry', 'trust'],
  habit:      ['prayer', 'the-word', 'obedience', 'faithfulness'],
  understand: ['the-word', 'understanding', 'wisdom', 'learning'],
  hope:       ['hope', 'promises', 'encouragement', 'patience'],
};

/** Age band → a light seasoning, last in the pool. */
export const AGE_TOPICS: Record<string, readonly string[]> = {
  '18-24': ['valuable', 'calling', 'friendship', 'heart'],
  '25-34': ['calling', 'work', 'planning', 'relationships'],
  '35-49': ['family', 'strength', 'rest', 'patience'],
  '50-64': ['wisdom', 'patience', 'faithfulness', 'contentment'],
  '65+':   ['eternal-life', 'heaven', 'peace', 'comforter'],
};

const GUIDED_IDS = new Set(GUIDED_TOPICS.map(t => t.id));

/** True when the answers carry anything the pool can use. */
export function hasSeasonSignal(answers: OnboardingAnswers | null | undefined): boolean {
  if (!answers) return false;
  return (answers.topics?.some(t => t in SEASON_TOPICS) ?? false)
    || (!!answers.goal && answers.goal in GOAL_TOPICS)
    || (!!answers.age && answers.age in AGE_TOPICS);
}

/** Her pool, strongest first, deduplicated, guided ids only. */
export function seasonPool(answers: OnboardingAnswers): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (ids: readonly string[] | undefined) => {
    for (const id of ids ?? []) if (GUIDED_IDS.has(id) && !seen.has(id)) { seen.add(id); out.push(id); }
  };
  for (const t of answers.topics ?? []) push(SEASON_TOPICS[t]);
  if (answers.goal) push(GOAL_TOPICS[answers.goal]);
  if (answers.age) push(AGE_TOPICS[answers.age]);
  return out;
}

/**
 * The home card's chips for today. Personalized when the answers say
 * anything: a window over HER pool that slides two places a day (so the row
 * is fresh but stays hers), topped up from the shared daily deal when the
 * pool is short. No answers → the shared deal, unchanged.
 */
export function seasonTopicIds(answers: OnboardingAnswers | null | undefined, dayNumber: number, count = 9): string[] {
  const pool = answers ? seasonPool(answers) : [];
  if (pool.length === 0) return featuredTopicIds(dayNumber, count);
  const n = Math.min(count, pool.length);
  const start = ((dayNumber * 2) % pool.length + pool.length) % pool.length;
  const out = Array.from({ length: n }, (_, i) => pool[(start + i) % pool.length]);
  if (out.length < count) {
    for (const id of featuredTopicIds(dayNumber, count * 2)) {
      if (out.length >= count) break;
      if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}
