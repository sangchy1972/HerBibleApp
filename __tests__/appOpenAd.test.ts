jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'active' },
}));
jest.mock('../src/services/firebase', () => ({ logEvent: jest.fn() }));
jest.mock('../src/services/adRevenue', () => ({
  onAdPaid: jest.fn(),
  normalizeValue: (v: number) => (v > 10 ? v / 1e6 : v),
}));

import { AppState, Platform } from 'react-native';
import { logEvent } from '../src/services/firebase';
import { onAdPaid } from '../src/services/adRevenue';
import {
  ANDROID_APP_OPEN_UNITS,
  APP_OPEN_EXPIRY_MS,
  __resetAppOpenForTest,
  appOpenOnForeground,
  isAppOpenFresh,
  maybeShowAppOpenAd,
  selectAppOpenUnit,
  startAppOpenAd,
  stopAppOpenAd,
} from '../src/services/appOpenAd';
import {
  isInterstitialVisible,
  noteInterstitialShown,
} from '../src/services/interstitialVisibility';

describe('Android App Open Ad service (HB_appopen_001..004)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-06T12:00:00Z'));
    (Platform as any).OS = 'android';
    (AppState as any).currentState = 'active';
    __resetAppOpenForTest();
  });

  afterEach(() => {
    __resetAppOpenForTest();
    jest.useRealTimers();
  });

  test('pure unit selector uses TestIds in dev and real HB_appopen_001..004 in prod', () => {
    expect(ANDROID_APP_OPEN_UNITS).toHaveLength(4);
    expect(selectAppOpenUnit(0, false).id).toBe('ca-app-pub-4656643588243987/5401165716');
    expect(selectAppOpenUnit(3, false).id).toBe('ca-app-pub-4656643588243987/2775002373');
    expect(selectAppOpenUnit(0, true, 'test-open').id).toBe('test-open');
  });

  test('freshness helper enforces 3.5-hour expiry window', () => {
    const now = Date.now();
    expect(isAppOpenFresh(now - 60_000, now)).toBe(true);
    expect(isAppOpenFresh(now - APP_OPEN_EXPIRY_MS - 1, now)).toBe(false);
    expect(isAppOpenFresh(0, now)).toBe(false);
  });

  test('steps down 001 -> 002 on load error, presents on app_open, and respects 60s floor', () => {
    const listeners: Record<string, ((e?: any) => void)[]> = {};
    const showMock = jest.fn().mockResolvedValue(undefined);
    const createdIds: string[] = [];

    const FakeAppOpenAd = {
      createForAdRequest: jest.fn((id: string) => {
        createdIds.push(id);
        for (const k of Object.keys(listeners)) delete listeners[k];
        return {
          addAdEventListener: (ev: string, fn: (e?: any) => void) => {
            (listeners[ev] = listeners[ev] || []).push(fn);
          },
          load: jest.fn(),
          show: showMock,
        };
      }),
    };
    const AdEventType = { LOADED: 'loaded', CLOSED: 'closed', ERROR: 'error', PAID: 'paid' };

    // Push the shared clock far into the past so the 60s floor is satisfied.
    jest.advanceTimersByTime(120_000);
    startAppOpenAd({
      AppOpenAd: FakeAppOpenAd,
      AdEventType,
      TestIds: { APP_OPEN: 'test-app-open' },
      isAdsRemoved: () => false,
    });
    expect(createdIds).toHaveLength(1);

    // Trigger load miss -> should step down after 1.5s
    listeners.error.forEach(fn => fn({ code: 'no-fill' }));
    jest.advanceTimersByTime(1600);
    expect(createdIds).toHaveLength(2);

    // Second tier loads cleanly
    listeners.loaded.forEach(fn => fn());

    // Non-launch placement is ignored (returns false so interstitial engine handles it)
    expect(maybeShowAppOpenAd('plan_end')).toBe(false);
    expect(showMock).not.toHaveBeenCalled();

    // Launch placement presents immediately
    expect(maybeShowAppOpenAd('app_open')).toBe(true);
    expect(showMock).toHaveBeenCalledTimes(1);

    // Close triggers reload, but immediate second show is blocked by 60s floor
    listeners.closed.forEach(fn => fn());
    listeners.loaded.forEach(fn => fn());
    expect(maybeShowAppOpenAd('cold_start')).toBe(false);

    // After 61s, show succeeds again
    jest.advanceTimersByTime(61_000);
    expect(maybeShowAppOpenAd('cold_start')).toBe(true);
    expect(showMock).toHaveBeenCalledTimes(2);

    // Sharing clock: external interstitial shown blocks App Open immediately
    listeners.closed.forEach(fn => fn());
    listeners.loaded.forEach(fn => fn());
    noteInterstitialShown();
    expect(maybeShowAppOpenAd('app_open')).toBe(false);

    stopAppOpenAd();
    expect(maybeShowAppOpenAd('app_open')).toBe(false);
  });

  test('appOpenOnForeground during active show never orphans CLOSED or freezes LoadingOverlay', () => {
    const adInstances: Array<{
      id: string;
      listeners: Record<string, ((e?: any) => void)[]>;
    }> = [];
    const FakeAppOpenAd = {
      createForAdRequest: jest.fn((id: string) => {
        const listeners: Record<string, ((e?: any) => void)[]> = {};
        adInstances.push({ id, listeners });
        return {
          addAdEventListener: (ev: string, fn: (e?: any) => void) => {
            (listeners[ev] = listeners[ev] || []).push(fn);
            return () => {
              listeners[ev] = (listeners[ev] || []).filter(f => f !== fn);
            };
          },
          load: jest.fn(),
          show: jest.fn().mockResolvedValue(undefined),
        };
      }),
    };
    const AdEventType = {
      LOADED: 'loaded',
      OPENED: 'opened',
      CLOSED: 'closed',
      ERROR: 'error',
      PAID: 'paid',
    };

    jest.advanceTimersByTime(120_000);
    startAppOpenAd({
      AppOpenAd: FakeAppOpenAd,
      AdEventType,
      TestIds: { APP_OPEN: 'test-app-open' },
      isAdsRemoved: () => false,
    });
    expect(adInstances).toHaveLength(1);
    adInstances[0].listeners.loaded.forEach(fn => fn());

    // Present ad -> visibility flag becomes true immediately before show()
    expect(maybeShowAppOpenAd('app_open')).toBe(true);
    expect(isInterstitialVisible()).toBe(true);

    // Android emits AppState -> 'active' BEFORE AdMob CLOSED fires!
    // appOpenOnForeground MUST be a no-op while showing === true.
    appOpenOnForeground();
    expect(adInstances).toHaveLength(1);
    expect(isInterstitialVisible()).toBe(true);

    // PAID emits normalized tROAS event
    (logEvent as jest.Mock).mockClear();
    (onAdPaid as jest.Mock).mockClear();
    adInstances[0].listeners.paid.forEach(fn =>
      fn({ value: 25000, currency: 'USD', precision: 3 }),
    );
    expect(onAdPaid).toHaveBeenCalledTimes(1);
    expect(logEvent).toHaveBeenCalledWith(
      'ad_impression_custom',
      expect.objectContaining({
        format: 'app_open',
        value: 0.025,
        currency: 'USD',
        precision: 3,
      }),
    );

    // CLOSED fires on the original ad -> clears visibility flag cleanly & starts preload!
    adInstances[0].listeners.closed.forEach(fn => fn());
    expect(isInterstitialVisible()).toBe(false);
    expect(adInstances).toHaveLength(2);
  });

  test('network load error backs off without stepping down tiers', () => {
    const createdIds: string[] = [];
    let currentListeners: Record<string, ((e?: any) => void)[]> = {};
    const FakeAppOpenAd = {
      createForAdRequest: jest.fn((id: string) => {
        createdIds.push(id);
        currentListeners = {};
        return {
          addAdEventListener: (ev: string, fn: (e?: any) => void) => {
            (currentListeners[ev] = currentListeners[ev] || []).push(fn);
            return () => {};
          },
          load: jest.fn(),
          show: jest.fn().mockResolvedValue(undefined),
        };
      }),
    };
    const AdEventType = { LOADED: 'loaded', OPENED: 'opened', CLOSED: 'closed', ERROR: 'error', PAID: 'paid' };

    startAppOpenAd({
      AppOpenAd: FakeAppOpenAd,
      AdEventType,
      TestIds: { APP_OPEN: 'test-app-open' },
      isAdsRemoved: () => false,
    });
    expect(createdIds).toHaveLength(1);

    // Network error should back off 10s (NOT 1.5s) and retry same tier
    currentListeners.error.forEach(fn => fn({ code: 'network-error' }));
    jest.advanceTimersByTime(3000);
    expect(createdIds).toHaveLength(1);
    jest.advanceTimersByTime(7500);
    expect(createdIds).toHaveLength(2);
  });
});
