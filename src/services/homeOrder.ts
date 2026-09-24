// Which of the two structured reading entries on the home tab leads —
// "My Reading Plans" or the 89-day Gospel & Psalm plan (owner 2026-09-24:
// "根据用户的选项…把 plans 展示到 psalms 上面"). Pure; the screen feeds it dates.
export interface HomeOrderInput {
  /** Local YYYY-MM-DD of the most recent reading-plan day she completed, or
   *  null when no plan is in progress. Empty string = an old record with no
   *  date (counts as "in progress", never as "recent"). */
  latestPlanYmd: string | null;
  /** Local YYYY-MM-DD of the most recent Gospel & Psalm day she read, or null. */
  latestGospelYmd: string | null;
  /** She has ever advanced or completed a Gospel & Psalm reading. */
  gospelTouched: boolean;
}

/** True → My Reading Plans renders above Gospel & Psalm. */
export function plansBeforeGospel(a: HomeOrderInput): boolean {
  if (a.latestPlanYmd == null) return false;        // nothing in progress: the default order
  if (!a.gospelTouched || !a.latestGospelYmd) return true;   // she reads plans, never the 89-day plan
  return a.latestPlanYmd > a.latestGospelYmd;        // whichever she used more recently leads; ties keep the default
}

/** The newest local YYYY-MM-DD among strings (ISO order sorts lexically). */
export function latestYmd(list: Array<string | null | undefined>): string | null {
  let best: string | null = null;
  for (const y of list) if (y && (best == null || y > best)) best = y;
  return best;
}

/** What a Gospel & Psalm slot remembers as its last reading once the day rolls
 *  over and `completedYmd` is cleared for the new day: today's stamp if she
 *  read, else whatever it already carried. Without this the home order saw
 *  `null` every morning and put the plans first regardless of recency
 *  (review 2026-09-24). */
export function carriedLastDone(p: { completedYmd: string | null; lastDoneYmd?: string | null }): string | null {
  return p.completedYmd ?? p.lastDoneYmd ?? null;
}
