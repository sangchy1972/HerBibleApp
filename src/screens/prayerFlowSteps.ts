// Narration cursor ↔ pager page for the daily prayer flow (dev-guide §5).
//
// The clips on the CDN are still cut as verse / meditation / action / prayer
// (dailyVerseAudioCdn SECTIONS, indices 0–3). The "Today's Practice" page was
// retired on the owner's call (2026-09-24: "把 practice for today 的这个环节全部
// 砍掉"), so the pager now runs verse → [context] → reflection → prayer and
// the cursor must SKIP clip 2: the reflection clip finishing advances straight
// to the prayer clip, and the prayer page plays clip 3. The context page has
// no clip (it never co-occurs with narration today) and maps to the verse
// clip, which is what the old identity did as well.
export const STEP_VERSE = 0;
export const STEP_REFLECTION = 1;
export const STEP_PRAYER = 3;

export interface FlowPages { medIdx: number; prayIdx: number }

/** The clip a pager page plays. */
export function stepForPage(page: number, pages: FlowPages): number {
  if (page === pages.prayIdx) return STEP_PRAYER;
  if (page === pages.medIdx) return STEP_REFLECTION;
  return STEP_VERSE;
}

/** The pager page a clip belongs on. */
export function pageForStep(step: number, pages: FlowPages): number {
  if (step === STEP_PRAYER) return pages.prayIdx;
  if (step === STEP_REFLECTION) return pages.medIdx;
  return 0;
}

/** The clip after `step`, or null once the closing prayer has played. */
export function nextStep(step: number): number | null {
  if (step === STEP_VERSE) return STEP_REFLECTION;
  if (step === STEP_REFLECTION) return STEP_PRAYER;
  return null;
}

/**
 * Strip falsy slots before passing children to react-native-pager-view.
 *
 * PagerView's childrenWithOverriddenStyle runs `React.Children.map(children, child =>
 * React.cloneElement(child, { style: [child.props.style, ...] }))`. In React 19,
 * `Children.map` still invokes its callback with `null` for `{cond && <View />}`
 * when `cond` is false, crashing synchronously with
 * `TypeError: Cannot read properties of null (reading 'props')` on holiday/batch-1
 * verses that have no `contextNote`.
 */
export function compactPagerPages<T>(pages: ReadonlyArray<T | false | null | undefined>): T[] {
  return pages.filter((p): p is T => Boolean(p));
}
