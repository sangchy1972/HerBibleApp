import { tallyRender, renderStormSummary, resetRenderTally } from '../renderStorm';
import { describeForCrash, installCrashDiagnostics, resetCrashDiagnosticsForTests, setFatalRecovery, ackRecovery, setDevOverrideForTests } from '../crashDiagnostics';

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

describe('crashDiagnostics — JS-fatal recovery', () => {
  const makeUtils = () => {
    const previous = jest.fn();
    let handler: ((e: unknown, fatal?: boolean) => void) | undefined;
    const utils = {
      getGlobalHandler: () => previous,
      setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => { handler = h; },
    };
    return { previous, utils, fire: (e: unknown, fatal?: boolean) => handler?.(e, fatal) };
  };
  beforeEach(() => { resetCrashDiagnosticsForTests(); setDevOverrideForTests(false); jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); resetCrashDiagnosticsForTests(); });

  it('remounts instead of crashing when a recovery is registered and the tree acks in time', () => {
    const { previous, utils, fire } = makeUtils();
    const recover = jest.fn();
    setFatalRecovery(recover);
    installCrashDiagnostics(utils);
    fire(new Error('boom'), true);
    expect(recover).toHaveBeenCalledTimes(1);
    expect(previous).not.toHaveBeenCalled();
    ackRecovery();
    jest.advanceTimersByTime(10_000);
    expect(previous).not.toHaveBeenCalled();
  });

  it('lets the original fatal through when the remounted tree never renders', () => {
    const { previous, utils, fire } = makeUtils();
    setFatalRecovery(jest.fn());
    installCrashDiagnostics(utils);
    const err = new Error('wedged');
    fire(err, true);
    jest.advanceTimersByTime(4_500);
    expect(previous).toHaveBeenCalledWith(err, true);
  });

  it('forwards non-fatal errors, and fatals once the recovery budget is spent', () => {
    const { previous, utils, fire } = makeUtils();
    const recover = jest.fn();
    setFatalRecovery(recover);
    installCrashDiagnostics(utils);
    fire(new Error('soft'), false);
    expect(previous).toHaveBeenCalledTimes(1);
    fire(new Error('one'), true); ackRecovery();
    fire(new Error('two'), true); ackRecovery();
    fire(new Error('three'), true);
    expect(recover).toHaveBeenCalledTimes(2);
    expect(previous).toHaveBeenCalledTimes(2);            // the soft one + the third fatal
  });

  it('never intercepts in a dev build (the red box is the point there)', () => {
    const { previous, utils, fire } = makeUtils();
    setDevOverrideForTests(true);
    const recover = jest.fn();
    setFatalRecovery(recover);
    installCrashDiagnostics(utils);
    fire(new Error('boom'), true);
    expect(recover).not.toHaveBeenCalled();
    expect(previous).toHaveBeenCalledTimes(1);
  });

  it('never intercepts without a registered recovery', () => {
    const { previous, utils, fire } = makeUtils();
    installCrashDiagnostics(utils);
    const err = new Error('boom');
    fire(err, true);
    expect(previous).toHaveBeenCalledWith(err, true);
  });
});
