// iOS-US: a show opportunity that finds the ladder's cache empty rides the
// fill it just requested, as long as it lands inside the wait window — the
// cold start's cache is empty by definition and an overnight return's was
// evicted, so until 2026-09-24 those asks never showed on this path (review).
// Mirrors adEngineHotStartWait.test.ts.
jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  NativeModules: {},
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));

import { startUsController, stopUsController, usOnShowOpportunity, usCancelPendingShow } from '../src/services/usInterstitial';

type Listener = (e?: unknown) => void;
class FakeAd {
  static all: FakeAd[] = [];
  listeners = new Map<string, Listener[]>();
  shown = 0;
  constructor() { FakeAd.all.push(this); }
  addAdEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
    return () => { this.listeners.set(type, (this.listeners.get(type) ?? []).filter(f => f !== fn)); };
  }
  load() { /* the test fires LOADED by hand */ }
  show() { this.shown += 1; return Promise.resolve(); }
  fire(type: string, e?: unknown) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn(e); }
}
const AdEventType = { LOADED: 'loaded', ERROR: 'error', CLOSED: 'closed', OPENED: 'opened', PAID: 'paid' };
const Interstitial = { createForAdRequest: () => new FakeAd() };
const shownTotal = () => FakeAd.all.reduce((n, a) => n + a.shown, 0);

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-09-24T08:00:00Z')); FakeAd.all = []; });
afterEach(() => { stopUsController(); jest.useRealTimers(); });

async function boot() {
  await startUsController({ Interstitial, AdEventType, isAdsRemoved: () => false });
  await Promise.resolve();
}

describe('usInterstitial fill wait', () => {
  it('shows the fill that lands inside the wait window', async () => {
    await boot();
    expect(usOnShowOpportunity('cold_start', 4_000)).toBe(false);   // nothing cached yet
    expect(FakeAd.all.length).toBeGreaterThan(0);                   // …but requests went out
    jest.advanceTimersByTime(1_000);
    FakeAd.all[0].fire('loaded');
    expect(shownTotal()).toBe(1);
  });

  it('lets the fill go unshown when it lands after the window', async () => {
    await boot();
    expect(usOnShowOpportunity('app_open', 4_000)).toBe(false);
    jest.advanceTimersByTime(5_000);
    FakeAd.all[0].fire('loaded');
    expect(shownTotal()).toBe(0);
  });

  it('does not wait at all for a natural-break placement', async () => {
    await boot();
    expect(usOnShowOpportunity('prayer_end')).toBe(false);
    FakeAd.all[0].fire('loaded');
    expect(shownTotal()).toBe(0);
  });

  it('drops the wait when the asking surface cancels it', async () => {
    await boot();
    expect(usOnShowOpportunity('cold_start', 4_000)).toBe(false);
    usCancelPendingShow();
    FakeAd.all[0].fire('loaded');
    expect(shownTotal()).toBe(0);
  });
});
