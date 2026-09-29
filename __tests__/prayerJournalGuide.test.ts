// The prayer-journal guide's rules (owner 2026-09-28): one spotlight over the
// home "My Prayers" card, once ever, and only once she has finished a prayer —
// after the FIRST flow for a new user, on the first home visit for a user who
// updated into this build.

import {
  prayerJournalGuideEligible, PRAYER_JOURNAL_GUIDE_DONE_KEY,
  PRAYER_JOURNAL_GUIDE_SETTLE_MS, PRAYER_JOURNAL_GUIDE_REVEAL_Y,
} from '../src/state/prayerJournalGuide';

describe('eligibility', () => {
  it('a new user: nothing until her first prayer is done, then yes', () => {
    expect(prayerJournalGuideEligible(false, false)).toBe(false);   // day-one flood — never here
    expect(prayerJournalGuideEligible(false, true)).toBe(true);     // back home after the first flow
  });
  it('an existing user has prayed before, so the first home visit qualifies', () => {
    expect(prayerJournalGuideEligible(false, true)).toBe(true);
  });
  it('once ever — the burned flag ends it for good', () => {
    expect(prayerJournalGuideEligible(true, true)).toBe(false);
    expect(prayerJournalGuideEligible(true, false)).toBe(false);
  });
});

describe('constants the screen and trigger share', () => {
  it('a versioned storage key, a short settle, a reveal band with room for the bubble', () => {
    expect(PRAYER_JOURNAL_GUIDE_DONE_KEY).toMatch(/:v\d+$/);
    expect(PRAYER_JOURNAL_GUIDE_SETTLE_MS).toBeGreaterThanOrEqual(500);
    expect(PRAYER_JOURNAL_GUIDE_SETTLE_MS).toBeLessThanOrEqual(2000);
    expect(PRAYER_JOURNAL_GUIDE_REVEAL_Y).toBeGreaterThan(100);
    expect(PRAYER_JOURNAL_GUIDE_REVEAL_Y).toBeLessThan(300);
  });
});
