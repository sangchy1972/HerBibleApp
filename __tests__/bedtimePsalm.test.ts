import {
  bedtimeShouldShow, afterBedtimeDismiss, afterBedtimeTake, afterBedtimeShown, nightKey, tonightsPsalm,
  EMPTY_BEDTIME, CALM_PSALMS, sanitizeBedtime,
} from '../src/services/bedtimePsalm';

const T = '2026-09-24';

describe('bedtime psalm card (owner 2026-09-24)', () => {
  it('shows only in the 21:00–00:59 window', () => {
    expect(bedtimeShouldShow(EMPTY_BEDTIME, T, 20)).toBe(false);
    expect(bedtimeShouldShow(EMPTY_BEDTIME, T, 21)).toBe(true);
    expect(bedtimeShouldShow(EMPTY_BEDTIME, T, 23)).toBe(true);
    expect(bedtimeShouldShow(EMPTY_BEDTIME, T, 0)).toBe(true);
    expect(bedtimeShouldShow(EMPTY_BEDTIME, T, 1)).toBe(false);
  });

  it('shows once per NIGHT — 00:30 belongs to the evening before', () => {
    const shown = afterBedtimeShown(EMPTY_BEDTIME, nightKey(T, 22));
    expect(bedtimeShouldShow(shown, T, 23)).toBe(false);
    expect(bedtimeShouldShow(shown, '2026-09-25', 0)).toBe(false);     // same night, past midnight
    expect(bedtimeShouldShow(shown, '2026-09-25', 21)).toBe(true);     // next night
  });

  it('three "Not tonight" in a row rest the card for two weeks; taking it resets', () => {
    let p = afterBedtimeDismiss(afterBedtimeDismiss(EMPTY_BEDTIME, T), T);
    expect(p.dismissStreak).toBe(2);
    expect(bedtimeShouldShow(p, '2026-09-25', 22)).toBe(true);
    p = afterBedtimeDismiss(p, T);
    expect(p.dismissStreak).toBe(0);
    expect(p.pausedUntilYmd).toBe('2026-10-08');
    expect(bedtimeShouldShow(p, '2026-10-07', 22)).toBe(false);
    expect(bedtimeShouldShow(p, '2026-10-08', 22)).toBe(true);
    expect(afterBedtimeTake(p).pausedUntilYmd).toBe('');
  });

  it("tonight's psalm is the evening slot's until the slot is complete, then a calm psalm by the day", () => {
    const view = { complete: false, today: { eveningPsalm: { chapter: 75 } } };
    expect(tonightsPsalm(view, 100)).toEqual({ chapter: 75 });
    expect(CALM_PSALMS).toContain(tonightsPsalm({ ...view, complete: true }, 100).chapter);
    expect(tonightsPsalm({ ...view, complete: true }, 3).chapter).toBe(CALM_PSALMS[3]);
  });

  it('tolerates a malformed persisted blob', () => {
    expect(sanitizeBedtime({ dismissStreak: -2, pausedUntilYmd: 5 })).toEqual(EMPTY_BEDTIME);
  });
});
