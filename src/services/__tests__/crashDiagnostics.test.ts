import { tallyRender, renderStormSummary, resetRenderTally } from '../renderStorm';
import { describeForCrash, installCrashDiagnostics, resetCrashDiagnosticsForTests } from '../crashDiagnostics';

describe('renderStorm', () => {
  beforeEach(() => resetRenderTally());

  it('ranks the components rendered inside the window, busiest first', () => {
    for (let i = 0; i < 40; i++) tallyRender('BibleScreen');
    for (let i = 0; i < 3; i++) tallyRender('AudioMiniHost');
    tallyRender('PlanScreen');
    expect(renderStormSummary()).toBe('BibleScreen:40 AudioMiniHost:3 PlanScreen:1');
  });

  it('forgets renders older than the window and caps the ring', () => {
    const t0 = 1_000_000;
    const spy = jest.spyOn(Date, 'now').mockReturnValue(t0);
    for (let i = 0; i < 100; i++) tallyRender('PrayerFlow');   // ring keeps the last 64
    spy.mockReturnValue(t0 + 5000);
    tallyRender('PrayerFlow');
    expect(renderStormSummary(t0 + 5000)).toBe('PrayerFlow:1');
    expect(renderStormSummary(t0)).toBe('PrayerFlow:64');
    spy.mockRestore();
  });

  it('reports none when nothing rendered', () => {
    expect(renderStormSummary()).toBe('none');
  });
});

describe('crashDiagnostics', () => {
  beforeEach(() => { resetRenderTally(); resetCrashDiagnosticsForTests(); });

  it('describes only the update-depth error', () => {
    tallyRender('BibleScreen');
    expect(describeForCrash(new Error('Maximum update depth exceeded. This can happen…')))
      .toEqual([['render_storm_3s', 'BibleScreen:1']]);
    expect(describeForCrash(new Error('Cannot read property x of undefined'))).toEqual([]);
    expect(describeForCrash(null)).toEqual([]);
  });

  it('wraps the global handler and always forwards the original error', () => {
    const previous = jest.fn();
    let current: ((e: unknown, fatal?: boolean) => void) | undefined = previous;
    const utils = {
      getGlobalHandler: () => current,
      setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => { current = h; },
    };
    installCrashDiagnostics(utils);
    expect(current).not.toBe(previous);
    const err = new Error('Maximum update depth exceeded');
    current!(err, true);
    expect(previous).toHaveBeenCalledWith(err, true);
    // idempotent: a second install does not wrap twice
    const wrapped = current;
    installCrashDiagnostics(utils);
    expect(current).toBe(wrapped);
  });

  it('does nothing when ErrorUtils is missing', () => {
    expect(() => installCrashDiagnostics({})).not.toThrow();
  });
});
