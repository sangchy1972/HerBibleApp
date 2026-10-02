// Per-unit fill ledger for the ladder's price comparison (ad-request spec
// v1.1, owner 2026-10-02: "把当前的上探…去往更高一层的 ecpm 上探，然后做好比价逻辑").
//
// A floor says what a tier PAYS when it fills; it says nothing about how
// often it fills. The explore layer asks the tier ABOVE the primary every
// 20 s, and promotion is decided here: the last WINDOW real outcomes of that
// unit (fill = 1, no-fill = 0; network errors are not outcomes) give a fill
// rate, and adLadders.planLayers promotes the explore tier to primary only
// once it has EXPLORE_MIN_SAMPLES outcomes with a rate ≥ EXPLORE_PROMOTE_RATE.
// One lucky fill never drags the ladder up; a tier that keeps filling is
// adopted without waiting for its impression to be shown and paid.
//
// Memory only — a session is the unit of exploration. The day's breakers
// (adEngine) are the brakes and stay persisted; this is the accelerator.

export const TIER_WINDOW = 10;

const outcomes = new Map<string, number[]>();

/** A REAL request outcome for a unit: true = filled, false = no-fill. */
export function recordTierOutcome(unitName: string, filled: boolean): void {
  const list = outcomes.get(unitName) ?? [];
  list.push(filled ? 1 : 0);
  if (list.length > TIER_WINDOW) list.splice(0, list.length - TIER_WINDOW);
  outcomes.set(unitName, list);
}

/** Fill rate over the unit's last TIER_WINDOW real outcomes; n = how many. */
export function tierFillRate(unitName: string): { n: number; rate: number } {
  const list = outcomes.get(unitName);
  if (!list || list.length === 0) return { n: 0, rate: 0 };
  return { n: list.length, rate: list.reduce((a, b) => a + b, 0) / list.length };
}

/** Local midnight (the engine's ensureDay) and tests. */
export function resetTierStats(): void {
  outcomes.clear();
}

/** The planner's read-only view. */
export const tierStats = { fillRate: tierFillRate };
