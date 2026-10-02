import { FORMAT_ORDER, SHARE_ART, VERSE_FORMATS, fitCard } from '../src/constants/shareBackgrounds';

describe('shareBackgrounds', () => {
  test('the bundled art fills two picker rows with the photo and today tiles, ids unique', () => {
    const ids = SHARE_ART.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    // 4 columns × 2 rows = 8 tiles: "your photo" + today's prayer photo + the art.
    expect(ids.length + 2).toBe(8);
    for (const a of SHARE_ART) expect(a.source).toBeTruthy();
  });

  test('fitCard keeps each ratio and never leaves the box', () => {
    for (const f of FORMAT_ORDER) {
      const { w, h } = VERSE_FORMATS[f];
      for (const [maxW, maxH] of [[348, 320], [278, 140], [388, 360], [100, 1000]] as const) {
        const box = fitCard(f, maxW, maxH);
        expect(box.width).toBeLessThanOrEqual(maxW);
        expect(box.height).toBeLessThanOrEqual(maxH + 1);
        expect(Math.abs(box.width / box.height - w / h)).toBeLessThan(0.02);
      }
    }
    expect(fitCard('square', 348, 320)).toEqual({ width: 320, height: 320 });
    expect(fitCard('story', 348, 320)).toEqual({ width: 180, height: 320 });
    expect(fitCard('portrait', 100, 1000)).toEqual({ width: 100, height: 150 });
  });
});
