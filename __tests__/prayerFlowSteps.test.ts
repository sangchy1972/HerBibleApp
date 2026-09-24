import { stepForPage, pageForStep, nextStep, STEP_VERSE, STEP_REFLECTION, STEP_PRAYER } from '../src/screens/prayerFlowSteps';

// The practice page is gone; the CDN clips are not. The cursor must walk
// verse (0) → reflection (1) → prayer (3) and never touch clip 2.
describe('prayer flow narration steps', () => {
  const short = { medIdx: 1, prayIdx: 2 };   // verse → reflection → prayer
  const withCtx = { medIdx: 2, prayIdx: 3 }; // verse → context → reflection → prayer

  it('maps pages to clips, skipping the retired practice clip', () => {
    expect(stepForPage(0, short)).toBe(STEP_VERSE);
    expect(stepForPage(1, short)).toBe(STEP_REFLECTION);
    expect(stepForPage(2, short)).toBe(STEP_PRAYER);
    expect(stepForPage(2, withCtx)).toBe(STEP_REFLECTION);
    expect(stepForPage(3, withCtx)).toBe(STEP_PRAYER);
    expect(stepForPage(1, withCtx)).toBe(STEP_VERSE);   // the context page has no clip
  });

  it('maps clips back to pages in both layouts', () => {
    for (const pages of [short, withCtx]) {
      expect(pageForStep(STEP_VERSE, pages)).toBe(0);
      expect(pageForStep(STEP_REFLECTION, pages)).toBe(pages.medIdx);
      expect(pageForStep(STEP_PRAYER, pages)).toBe(pages.prayIdx);
      expect(pageForStep(2, pages)).toBe(0);            // an impossible cursor lands on the verse, never off the pager
    }
  });

  it('advances verse → reflection → prayer → stop', () => {
    expect(nextStep(STEP_VERSE)).toBe(STEP_REFLECTION);
    expect(nextStep(STEP_REFLECTION)).toBe(STEP_PRAYER);
    expect(nextStep(STEP_PRAYER)).toBeNull();
    expect(nextStep(2)).toBeNull();
  });

  it('round-trips every page', () => {
    for (const pages of [short, withCtx]) {
      for (const p of [0, pages.medIdx, pages.prayIdx]) expect(pageForStep(stepForPage(p, pages), pages)).toBe(p);
    }
  });
});
