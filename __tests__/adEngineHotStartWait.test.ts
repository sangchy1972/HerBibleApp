// A hot-start opportunity that finds the cache empty (every ad evicted while
// the app slept) must ride the fill it just requested, as long as that fill
// lands inside the wait window (owner 2026-09-16: "the ad on the loading page
// often never opens").
jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android ?? o.default },
  NativeModules: {},
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));

import { startAdEngine, engineOnShowOpportunity, stopAdEngine } from '../src/services/adEngine';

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

beforeEach(() => { jest.useFakeTimers(); FakeAd.all = []; });
afterEach(() => { stopAdEngine(); jest.useRealTimers(); });

async function boot() {
  await startAdEngine({ Interstitial, AdEventType, isAdsRemoved: () => false } as never);
  await Promise.resolve();
}

describe('adEngine hot-start fill wait', () => {
  it('shows the fill that lands inside the wait window', async () => {
    await boot();
    expect(engineOnShowOpportunity('app_open', false, 5_000)).toBe(false);   // nothing cached yet
    expect(FakeAd.all.length).toBeGreaterThan(0);                          // …but requests went out
    jest.advanceTimersByTime(1_000);
    FakeAd.all[0].fire('loaded');
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(1);
  });

  it('lets the fill go unshown when it lands after the window', async () => {
    await boot();
    expect(engineOnShowOpportunity('app_open', false, 5_000)).toBe(false);
    jest.advanceTimersByTime(6_000);
    FakeAd.all[0].fire('loaded');
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(0);
  });

  it('does not wait at all for a natural-break placement', async () => {
    await boot();
    expect(engineOnShowOpportunity('prayer_end')).toBe(false);
    FakeAd.all[0].fire('loaded');
    expect(FakeAd.all.reduce((n, a) => n + a.shown, 0)).toBe(0);
  });
});
