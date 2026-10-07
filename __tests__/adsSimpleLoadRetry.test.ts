import { simpleLoadRetryDelayMs } from '../src/services/ads';

// The non-US iOS path used to make exactly ONE request per session when the
// first load failed (owner 2026-10-07: "iOS 一个广告都刷不出来"). The retry
// schedule is the pure half; the wiring (one load in flight, foreground and
// opportunity asking at once) lives in ads.ts next to it.
describe('simpleLoadRetryDelayMs — a failed load is asked again, backing off', () => {
  it('backs off 10 → 20 → 40 → 60 s and caps there', () => {
    expect(simpleLoadRetryDelayMs(1, 0.5)).toBe(10_000);
    expect(simpleLoadRetryDelayMs(2, 0.5)).toBe(20_000);
    expect(simpleLoadRetryDelayMs(3, 0.5)).toBe(40_000);
    expect(simpleLoadRetryDelayMs(4, 0.5)).toBe(60_000);
    expect(simpleLoadRetryDelayMs(9, 0.5)).toBe(60_000);
  });
  it('jitters ±15 % so a fleet of phones never retries in lock-step', () => {
    expect(simpleLoadRetryDelayMs(1, 0)).toBe(8_500);
    expect(simpleLoadRetryDelayMs(1, 1)).toBe(11_500);
  });
  it('never waits longer than a minute or shorter than a few seconds', () => {
    for (let n = 1; n < 12; n++) {
      const d = simpleLoadRetryDelayMs(n, Math.random());
      expect(d).toBeGreaterThanOrEqual(8_500);
      expect(d).toBeLessThanOrEqual(69_000);
    }
  });
});
