// The iOS +5% type scale (owner 2026-09-17): every stylesheet fontSize and
// lineHeight is scaled at StyleSheet.create time, nothing else is touched.

import { scaleTextStyles, IOS_TYPE_SCALE } from '../src/utils/iosTypeScale';

describe('scaleTextStyles', () => {
  it('scales fontSize and lineHeight together and rounds to two decimals', () => {
    const out = scaleTextStyles({ body: { fontSize: 15, lineHeight: 22, color: '#000' } }, 1.05);
    expect(out.body).toEqual({ fontSize: 15.75, lineHeight: 23.1, color: '#000' });
  });

  it('leaves styles without text metrics untouched — same object identity', () => {
    const card = { padding: 16, borderRadius: 14 };
    const out = scaleTextStyles({ card, title: { fontSize: 20 } }, 1.05);
    expect(out.card).toBe(card);
    expect(out.title).toEqual({ fontSize: 21 });
  });

  it('ignores non-numeric and non-finite values', () => {
    const out = scaleTextStyles({ a: { fontSize: '16' as unknown as number }, b: { lineHeight: NaN }, c: null as unknown as Record<string, unknown> }, 1.05);
    expect(out.a).toEqual({ fontSize: '16' });
    expect(out.b).toEqual({ lineHeight: NaN });
    expect(out.c).toBeNull();
  });

  it('does not mutate the input', () => {
    const input = { t: { fontSize: 10 } };
    scaleTextStyles(input, IOS_TYPE_SCALE);
    expect(input.t.fontSize).toBe(10);
  });

  it('the factor is five percent', () => {
    expect(IOS_TYPE_SCALE).toBe(1.05);
  });
});
