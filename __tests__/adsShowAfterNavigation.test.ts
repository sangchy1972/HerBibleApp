import { navSettleDelayMs, presenterBlockedBySheet, SHEET_DEFER_MS } from '../src/services/ads';

// iOS presents an interstitial from the topmost presented view controller, so
// a call site that dismisses a fullScreenModal must let the transition settle
// (320 ms slide) before presenting; Android ads are their own Activity.
describe('showInterstitialAfterNavigation settle delay', () => {
  it('waits past the modal transition on iOS and not at all on Android', () => {
    expect(navSettleDelayMs('ios')).toBeGreaterThanOrEqual(400);
    expect(navSettleDelayMs('android')).toBe(0);
  });
});

// An RN <Modal> is a presented view controller too: an ad presented from it is
// dismissed together with it (the share sheet closing itself when she comes
// back from WhatsApp, 600 ms after the hot-start ad presented over it). iOS
// waits for the sheet; Android interstitials are Activities and never care.
describe('the iOS sheet gate', () => {
  it('blocks a present on iOS only while a sheet is open', () => {
    expect(presenterBlockedBySheet('ios', true)).toBe(true);
    expect(presenterBlockedBySheet('ios', false)).toBe(false);
    expect(presenterBlockedBySheet('android', true)).toBe(false);
    expect(presenterBlockedBySheet('android', false)).toBe(false);
  });
  it('parks the opportunity for a bounded time — a break she walked away from must not fire minutes later', () => {
    expect(SHEET_DEFER_MS).toBeGreaterThanOrEqual(5_000);
    expect(SHEET_DEFER_MS).toBeLessThanOrEqual(15_000);
  });
});
