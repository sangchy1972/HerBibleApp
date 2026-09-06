// Every link the app can receive lands somewhere sane — and the plan card in
// an email lands ON THAT PLAN (owner 2026-09-06: "不能直接进入到他们看到的 plan 界面").
import { deepLinkPath, routeForPath } from '../src/navigation/deepLinkRoutes';

const deps = { hasPlan: (s: string) => s === 'overcoming-anxiety', kindByTime: () => 'morning' as const };
const route = (url: string) => routeForPath(deepLinkPath(url), deps);

describe('deepLinkPath', () => {
  test('custom scheme and the Worker\'s /go carry the same target', () => {
    expect(deepLinkPath('herbible://plan/overcoming-anxiety')).toBe('plan/overcoming-anxiety');
    expect(deepLinkPath('https://email.everlandapps.com/go?to=plan%2Fovercoming-anxiety&l=en')).toBe('plan/overcoming-anxiety');
    expect(deepLinkPath('https://email.everlandapps.com/go?l=pt&to=plans')).toBe('plans');
    expect(deepLinkPath('herbible://verse-of-day?src=widget')).toBe('verse-of-day');
    expect(deepLinkPath('herbible://')).toBe('');
  });
  test('anything that is not ours is null (a magic link, the prefs page, another host)', () => {
    expect(deepLinkPath('https://herbible-d1cc7.firebaseapp.com/__/auth/action?mode=signIn')).toBeNull();
    expect(deepLinkPath('https://email.everlandapps.com/email/prefs?token=abc')).toBeNull();
    expect(deepLinkPath('https://evil.example.com/go?to=plan%2Fx')).toBeNull();
    expect(deepLinkPath('')).toBeNull();
  });
});

describe('routeForPath', () => {
  test('a known plan opens its detail page; an unknown one falls back to the Explore tab', () => {
    expect(route('https://email.everlandapps.com/go?to=plan%2Fovercoming-anxiety&l=en'))
      .toEqual({ screen: 'FeaturedPlanDetail', params: { slug: 'overcoming-anxiety' } });
    expect(route('herbible://plan/does-not-exist')).toEqual({ screen: 'Tabs', params: { screen: 'plan', params: { tab: 'explore' } } });
    expect(route('herbible://plan/../../etc')).toEqual({ screen: 'Tabs', params: { screen: 'plan', params: { tab: 'explore' } } });
  });
  test('the other targets', () => {
    expect(route('herbible://verse-of-day')).toEqual({ screen: 'Tabs' });
    expect(route('herbible://')).toEqual({ screen: 'Tabs' });
    expect(route('herbible://prayer')).toEqual({ screen: 'PrayerFlow', params: { kind: 'morning' } });
    expect(route('herbible://quiz')).toEqual({ screen: 'Quiz' });
    expect(route('https://email.everlandapps.com/go?to=badges&l=de')).toEqual({ screen: 'Achievement' });
    expect(route('https://email.everlandapps.com/go?to=plans&l=de')).toEqual({ screen: 'Tabs', params: { screen: 'plan', params: { tab: 'explore' } } });
  });
  test('unknown paths and foreign URLs never navigate', () => {
    expect(route('herbible://nope')).toBeNull();
    expect(route('https://herbible-d1cc7.firebaseapp.com/__/auth/action?mode=signIn')).toBeNull();
  });
});
