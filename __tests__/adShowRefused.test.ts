// A presentation REFUSED after show() — UIKit while a fullScreenModal is still
// being dismissed on iOS, onAdFailedToShowFullScreenContent on Android — reaches
// JS as the ERROR event, never as CLOSED, and after the bridge already resolved
// show(). Until 2026-09-28 neither engine reset its `showing` latch on that
// path: the next opportunity (and every one after it, until the day rolled)
// returned false, and the shared visible flag lied for 45 s. Both engines must
// treat it as "the ad is spent": drop the latch, drop the flag, refill, and
// NOT count it as a no-fill / breaker strike against the unit.
jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios ?? o.default },
  NativeModules: {},
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
}));

import { startAdEngine, engineOnShowOpportunity, stopAdEngine } from '../src/services/adEngine';
import { startUsController, stopUsController, usOnShowOpportunity } from '../src/services/usInterstitial';
import {
  isInterstitialVisible,
  setInterstitialVisible,
  __resetInterstitialClockForTest,
} from '../src/services/interstitialVisibility';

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
  has(type: string) { return (this.listeners.get(type) ?? []).length > 0; }
}
const AdEventType = { LOADED: 'loaded', ERROR: 'error', CLOSED: 'closed', OPENED: 'opened', PAID: 'paid' };
const Interstitial = { createForAdRequest: () => new FakeAd() };
const shownTotal = () => FakeAd.all.reduce((n, a) => n + a.shown, 0);
const shownAds = () => FakeAd.all.filter(a => a.shown > 0);
/** The one ad shown so far — call it right after the first show. */
const theShown = () => { const s = shownAds(); if (s.length !== 1) throw new Error(`expected one shown ad, got ${s.length}`); return s[0]; };

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date('2026-09-28T09:00:00Z')); FakeAd.all = []; setInterstitialVisible(false); __resetInterstitialClockForTest(); });
afterEach(() => { stopAdEngine(); stopUsController(); setInterstitialVisible(false); __resetInterstitialClockForTest(); jest.useRealTimers(); });

describe('Android engine — a present refused after show()', () => {
  async function boot() {
    await startAdEngine({ Interstitial, AdEventType, isAdsRemoved: () => false } as never);
    await Promise.resolve();
  }
  it('resets the latch and the visible flag, and the next opportunity shows again', async () => {
    await boot();
    for (const a of FakeAd.all) a.fire('loaded');           // fill whatever was requested
    expect(engineOnShowOpportunity('prayer_end')).toBe(true);
    expect(shownTotal()).toBe(1);
    expect(isInterstitialVisible()).toBe(true);
    const spent = theShown();
    spent.fire('error', { code: 'internal-error', message: 'presentation refused' });
    expect(isInterstitialVisible()).toBe(false);            // no 45 s lie
    for (const a of FakeAd.all) if (a.shown === 0) a.fire('loaded');   // refills landed
    expect(engineOnShowOpportunity('nav')).toBe(true);      // not blocked for the day
    expect(shownTotal()).toBe(2);
    expect(spent.shown).toBe(1);                            // the spent ad is never re-shown
    expect(shownAds().length).toBe(2);                      // a different ad carried the second show
  });
});

describe('iOS-US ladder — a present refused after show()', () => {
  async function boot() {
    await startUsController({ Interstitial, AdEventType, isAdsRemoved: () => false });
    await Promise.resolve();
  }
  it('resets the latch and the visible flag, and the next opportunity shows again', async () => {
    await boot();
    for (const a of FakeAd.all) a.fire('loaded');
    expect(usOnShowOpportunity('prayer_end')).toBe(true);
    expect(shownTotal()).toBe(1);
    expect(isInterstitialVisible()).toBe(true);
    const spent = theShown();
    spent.fire('error', { code: 'internal-error', message: 'presentation refused' });
    expect(isInterstitialVisible()).toBe(false);
    for (const a of FakeAd.all) if (a.shown === 0) a.fire('loaded');
    expect(usOnShowOpportunity('nav')).toBe(true);
    expect(shownTotal()).toBe(2);
    expect(spent.shown).toBe(1);
    expect(shownAds().length).toBe(2);
  });
  it('a plain CLOSED still ends a show the ordinary way', async () => {
    await boot();
    for (const a of FakeAd.all) a.fire('loaded');
    expect(usOnShowOpportunity('prayer_end')).toBe(true);
    const ad = theShown();
    ad.fire('opened');
    ad.fire('closed');
    expect(isInterstitialVisible()).toBe(false);
  });
});
