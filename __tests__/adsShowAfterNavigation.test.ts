import { navSettleDelayMs } from '../src/services/ads';

// iOS presents an interstitial from the topmost presented view controller, so
// a call site that dismisses a fullScreenModal must let the transition settle
// (320 ms slide) before presenting; Android ads are their own Activity.
describe('showInterstitialAfterNavigation settle delay', () => {
  it('waits past the modal transition on iOS and not at all on Android', () => {
    expect(navSettleDelayMs('ios')).toBeGreaterThanOrEqual(400);
    expect(navSettleDelayMs('android')).toBe(0);
  });
});
