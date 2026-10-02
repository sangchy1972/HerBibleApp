import { recordTierOutcome, resetTierStats, tierFillRate, tierStats, TIER_WINDOW } from '../src/services/adTierStats';

describe('adTierStats — the fill ledger behind the price comparison', () => {
  beforeEach(() => resetTierStats());
  it('an unknown unit has no samples', () => {
    expect(tierFillRate('HB_int_splash_7')).toEqual({ n: 0, rate: 0 });
  });
  it('counts fills and no-fills over a rolling window', () => {
    recordTierOutcome('u', true); recordTierOutcome('u', false); recordTierOutcome('u', true); recordTierOutcome('u', true);
    expect(tierFillRate('u')).toEqual({ n: 4, rate: 0.75 });
    for (let i = 0; i < TIER_WINDOW; i++) recordTierOutcome('u', false);
    expect(tierFillRate('u')).toEqual({ n: TIER_WINDOW, rate: 0 });   // the early fills aged out
  });
  it('units are independent and the planner view reads the same ledger', () => {
    recordTierOutcome('a', true); recordTierOutcome('b', false);
    expect(tierStats.fillRate('a')).toEqual({ n: 1, rate: 1 });
    expect(tierStats.fillRate('b')).toEqual({ n: 1, rate: 0 });
  });
  it('midnight resets everything', () => {
    recordTierOutcome('a', true); resetTierStats();
    expect(tierFillRate('a').n).toBe(0);
  });
});
