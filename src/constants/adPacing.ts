// The ONE global floor between any two interstitials — now day-tiered in ONE
// single place so every show path (adEngine, usInterstitial, appOpenAd, ads)
// reads the exact same cooldown for the user's current lifecycle day:
//   • Day 1 (installDayIndex === 0): 90s — gentle retention protection after first Amen
//   • Day 2 (installDayIndex === 1): 60s — transitional pacing
//   • Day 3+ (installDayIndex >= 2): 45s — aggressive monetization (paired with
//     4-switch nav_churn & bgCausedByAd chain protection)
//
// `MIN_AD_INTERVAL_MS` stays exported as the Day-2 baseline (60s) and default
// before `adFrequency` hydrates so unit tests and callers stay consistent.
export const DAY1_AD_INTERVAL_MS = 90 * 1000;
export const DAY2_AD_INTERVAL_MS = 60 * 1000;
export const DAY3_PLUS_AD_INTERVAL_MS = 45 * 1000;
export const MIN_AD_INTERVAL_MS = DAY2_AD_INTERVAL_MS;

/** Pure day-tiered global cooldown between any two interstitials. */
export function minAdIntervalMsForDay(dayIndex: number): number {
  if (dayIndex <= 0) return DAY1_AD_INTERVAL_MS;
  if (dayIndex === 1) return DAY2_AD_INTERVAL_MS;
  return DAY3_PLUS_AD_INTERVAL_MS;
}

// Defaults to Day 2 (60s) until adFrequency hydrates `installDayIndex()`.
let activePacingDayIndex = 1;

export function setAdPacingDayIndex(dayIndex: number): void {
  activePacingDayIndex = Number.isFinite(dayIndex) ? Math.max(0, Math.floor(dayIndex)) : 1;
}

export function currentMinAdIntervalMs(): number {
  return minAdIntervalMsForDay(activePacingDayIndex);
}

export function __resetAdPacingForTest(): void {
  activePacingDayIndex = 1;
}

/**
 * Every placement a CALLER may ask for.
 *
 * This union used to be re-typed in three files (ads / adEngine / usInterstitial)
 * — the same trap MIN_AD_INTERVAL_MS had. Adding a placement meant editing three
 * unions and a miss only showed up as a type error in whichever file you forgot,
 * or worse, in none of them. One definition now.
 *
 * `onboarding_first` is NOT here on purpose: it is the engine's own internal
 * placement, never something a trigger asks for (adEngine widens the type itself).
 */
export type AdPlacement =
  | 'prayer_end'
  | 'gospel_end'
  | 'plan_end'
  | 'chapter_end'      // Dismissing ChapterDoneCelebration after completing a Bible chapter
  | 'story_step'       // Forward act transitions inside BibleStory (Act 1→2, 2→3, 3→Done) & story switching
  | 'story_end'        // Leaving Bible Story or advancing to Next Episode after completing the 3-act ceremony (respects global 60s floor)
  | 'affirmations_end' // Leaving Daily Affirmations after viewing >=3 cards
  | 'quiz_retry'
  | 'memory_end'  // Leaving Scripture Memory after completing all 3 steps (respects global 60s floor)
  | 'mood_verse'  // Continue on the mood check-in's verse card, 400 ms after the tap
  | 'false_friend' // Next word / Finish deck after a False Friends card is completed (not on a review flip)
  | 'topic_page'   // a forward step inside Topics: list → topic, topic → question, topic → related topic
  | 'nav'         // every 3rd qualifying transition, day ≥ 3
  | 'nav_churn'   // >5 screen switches AND ≥60s quiet — see services/adFrequency
  | 'app_open'
  | 'cold_start'  // the launch overlay's verse scene on a cold start (returning users) — see adFrequency.requestLaunchAd
  | 'unknown';
