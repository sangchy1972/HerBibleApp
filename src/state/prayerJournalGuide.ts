// Rules for the prayer-journal guide — pure, zero-import, unit-tested.
//
// The home screen's "My Prayers" card gets ONE spotlight, once ever (owner
// 2026-09-28). WHEN differs by who she is, and one rule covers both:
//   • a new user meets it the first time she is back on the home screen after
//     her FIRST completed prayer flow — never inside the day-one onboarding
//     flood (owner: "否则新用户的引导太多了");
//   • an existing user updating into this build has prayed before, so the
//     same rule fires on her first visit to the home screen.
// "Has prayed" is PrayerContext.everPrayed: any day record with a prayer done.
// The coordinator adds the rest (one prompt at a time, the tour gate); the
// trigger adds a short settle after focus so the ask never lands on the heels
// of the flow's own exit or a TabSection entrance.

export const PRAYER_JOURNAL_GUIDE_DONE_KEY = 'prayerJournalGuide:done:v1';

/** Focus → request: lets the home entrances land and spaces the guide from
 *  whatever prompt just closed. */
export const PRAYER_JOURNAL_GUIDE_SETTLE_MS = 900;

/** Where the reveal parks the card's top edge (window y) — room for the
 *  bubble above AND below on the smallest screens. */
export const PRAYER_JOURNAL_GUIDE_REVEAL_Y = 180;

/** Should the guide OFFER itself? `done` is the lifetime flag (burned when the
 *  overlay arms), `everPrayed` the "she has finished a prayer" signal. */
export function prayerJournalGuideEligible(done: boolean, everPrayed: boolean): boolean {
  return !done && everPrayed;
}
