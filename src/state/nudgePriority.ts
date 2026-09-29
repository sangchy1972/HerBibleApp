// Priority + arbitration for the proactive-nudge coordinator. Pure (no React /
// RN imports) so the arbiter is unit-testable in isolation.
//
// The coordinator shows at most ONE blocking prompt on screen at a time. Among
// all currently-eligible prompts it picks the highest priority (lowest number).
// A per-app-open BUDGET throttles the "nudge" prompts (login / set-reminder /
// widget / …) to one per open, so a single open can't bombard the user — but
// "reward" prompts (badge unlock) and the daily mood ritual bypass the budget
// (`ignoresBudget`) because those are expected and welcome.

export type NudgeId =
  | 'firstRunTour'
  | 'weeklyRecap'
  | 'missedPrayer'
  | 'achievementUnlock'
  | 'streakDaily'
  | 'resumeReminders'
  | 'followHimOptin'
  | 'setReminderTime'
  | 'streakGuide'
  | 'planGuide'
  | 'bibleGuide'
  | 'lexiconGuide'
  | 'prayerJournalGuide'
  | 'moodCheckIn'
  | 'emailSoftAsk'
  | 'login'
  | 'widgetInstall'
  | 'overlayCards'
  | 'quizPromo'
  | 'bedtimePsalm'
  | 'streakCongrats'
  | 'rate'
  | 'adInterstitial';

// Lower number = higher priority (shown first). See the plan for rationale.
export const NUDGE_PRIORITY: Record<NudgeId, number> = {
  // The first-run home tour outranks everything: it runs exactly once, on the
  // very first open after the questionnaire, and nothing may sit on top of it.
  firstRunTour:       5,
  // The weekly recap unlock (owner 2026-09-05: highest of all). Only the
  // once-ever first-run tour outranks it, and the two cannot collide — recap
  // exempts users younger than 3 days. At most one show per day, three per
  // week, gone once opened (services/weeklyRecap.ts owns that gating).
  weeklyRecap:        8,
  // The missed-prayer card (owner 2026-09-24: "force it after she opens the
  // app"): one of the last three days has exactly one prayer done → walk her
  // to the other. Above every ask and ritual, below the recap and the tour;
  // ignoresBudget like the rewards. components/MissedPrayerHost.tsx.
  missedPrayer:       9,
  achievementUnlock: 10,
  // The once-a-day full-screen streak ritual (first open of each local day,
  // streak ≥ 1). Right after achievement unlocks: a reward she just earned
  // still lands first; the reminder not to break the chain beats every ask.
  streakDaily:       12,
  // The >3-min-away resume pitch for notification-less users (owner
  // 2026-08-21): right after the streak ritual in rank — the daily flame
  // still owns the first moment of a day, but this beats every other ask.
  resumeReminders:   14,
  followHimOptin:    20,
  setReminderTime:   30,
  // The rookie streak guide: a day-1 teaching moment right after a prayer
  // lands. Above the mood ritual (it fires at the exact half-lit moment and
  // the mood sheet can wait a minute), below the asks that unlock hardware.
  streakGuide:       35,
  // Plan discovery: the once-ever feature tutorial. Below the streak guide (a
  // fresher, time-sensitive moment) so on a day both fire, streak teaches
  // first and this one takes the next opening.
  planGuide:         38,
  // The reader tutorial, on her first ever visit to the Bible tab. Just below
  // plan discovery so a day where both come due teaches plans first — but in
  // practice they can't collide: this one only ever asks from the Bible tab, and
  // both of the plan guide's paths only ask from Home or the Plan tab.
  bibleGuide:        39,
  moodCheckIn:       40,
  // The word-study spotlight (owner 2026-09-18): the KJV reader's second
  // tutorial, offered twice. Only ever asks from the Bible tab and only after
  // the reader tour has been seen — it cannot collide with anything above.
  lexiconGuide:      41,
  // The "My Prayers" home card's once-ever spotlight (owner 2026-09-28): the
  // first home visit after her first completed prayer — or, for a user
  // updating into this build, her first home visit. Below the streak guide
  // that the same first prayer lights (that one teaches first, this takes the
  // next opening) and below the mood ritual; above every ask.
  // components/PrayerJournalGuideTrigger.tsx.
  prayerJournalGuide: 42,
  // Email soft-ask after her first plan day (1.6.2): a real ask, budgeted,
  // once in a lifetime — components/EmailSoftAskHost.tsx.
  emailSoftAsk:      45,
  login:             50,
  widgetInstall:     60,
  // The "Appear on top" ask for the daily overlay cards (verse + quiz popups
  // over the launcher). Just below the widget: both are retention hardware,
  // but the widget is the cheaper grant (one launcher dialog vs a trip into
  // system settings), so on a day both are due the easier yes goes first.
  overlayCards:      62,
  // Between the widget ask and the rate prompt. It yields to everything that is
  // either a reward she earned or an ask that unlocks real functionality, and
  // outranks only the rate prompt — which can always wait another day. It is
  // BUDGETED (never ignoresBudget): a feature promo is the least important
  // thing on this list, and the per-wave blocking cap is already tight enough
  // to crowd out a badge she just earned.
  quizPromo:         65,
  // "A Psalm before sleep" (owner 2026-09-24): the evening ritual card, only
  // 21:00–00:59. A promo like the quiz card, BUDGETED, one notch below it.
  // components/BedtimePsalmHost.tsx.
  bedtimePsalm:      66,
  streakCongrats:    70,
  rate:              80,
  adInterstitial:    90,
};

// At most this many BUDGETED (non-ignoresBudget) blocking nudges per wave.
// 1 → 2 (owner 2026-08-08).
export const MAX_BUDGETED_PER_OPEN = 2;
// HARD cap on TOTAL blocking prompts per wave — counting rewards, both guides
// and the daily mood ritual too. Enforced ABOVE ignoresBudget, so it is the one
// number that bounds how many surfaces she can meet in a row. 2 → 3 (owner).
export const MAX_BLOCKING_PER_OPEN = 3;
// Minimum spacing between two BUDGETED nudges (login/set-reminder/widget).
// 6h → 30s (owner 2026-08-08): with the wave reset below doing the real pacing,
// this is now just an anti-stacking gap, not a per-day rationing device.
export const BUDGETED_NUDGE_FLOOR_MS = 30 * 1000;

// After this much QUIET (no blocking prompt shown), the per-wave counters reset
// and the queue gets another wave — WITHOUT needing a background/foreground
// cycle.
//
// Why this exists: MAX_BLOCKING_PER_OPEN used to be released only by an
// AppState 'active' event, so a user who finishes her morning prayer and then
// keeps using the app — reading, browsing plans, never leaving — saw the first
// two prompts and NOTHING else, no matter how long she stayed. On day one that
// queue is seven deep (badge, streak guide, mood, login, widget, plan guide,
// rate), so five of them were reachable only by luck.
//
// 10min → 10s (owner 2026-08-08). This is now the PRIMARY pacing mechanism:
// three surfaces per wave, ten quiet seconds, then the next wave. The queue
// drains within one sitting by design — the caps only stop prompts landing
// back-to-back on the same tap.
export const NUDGE_WAVE_QUIET_MS = 10 * 1000;

/** Has enough quiet passed since the last blocking prompt to start a new wave?
 *  `lastShownAt === 0` means none has shown this open — nothing to reset. */
export function startsNewWave(lastShownAt: number, now: number): boolean {
  return lastShownAt > 0 && now - lastShownAt >= NUDGE_WAVE_QUIET_MS;
}

export interface ArbiterReq {
  id: NudgeId;
  priority: number;
  eligible: boolean;
  ignoresBudget?: boolean;
}

/** The single blocking nudge that may show right now, or null.
 *  - blockingRemaining: total blocking slots left this open (the 2-cap).
 *  - budgetRemaining: budgeted-nudge slots left (0 also when inside the floor). */
export function pickActiveNudge(reqs: ArbiterReq[], budgetRemaining: number, blockingRemaining: number): NudgeId | null {
  if (blockingRemaining <= 0) return null;
  const eligible = reqs.filter(r => r.eligible).sort((a, b) => a.priority - b.priority);
  for (const r of eligible) {
    if (r.ignoresBudget || budgetRemaining > 0) return r.id;
  }
  return null;
}
