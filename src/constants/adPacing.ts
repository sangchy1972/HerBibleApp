// The ONE global floor between any two interstitials.
//
// This constant used to be re-typed in three places — adEngine (Android),
// usInterstitial (the iOS US ladder) and ads (the iOS non-US single unit) — and
// docs/ad-routing.md §4 flagged it as a silent trap: changing one left the other
// two at the old value while the person editing believed they had moved the
// global floor. It lives here now so there is exactly one number to change.
//
// 60s → 30s on 2026-08-08 (owner); 30s → 60s on 2026-08-14 (owner: ad density
// felt too high). The 30s spell is also what made the ad-close hot-start chain
// reachable (see adFrequency's bgCausedByAd) — that fix stays regardless of
// this number. Every show path still enforces it, and it is the ONLY thing
// standing between e.g. a prayer_end ad and the hot-start ad that could
// otherwise follow it seconds later — do not remove it, only tune it.
export const MIN_AD_INTERVAL_MS = 60 * 1000;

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
  | 'story_end'        // Leaving Bible Story after completing the 3-act ceremony (respects global 60s floor)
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
