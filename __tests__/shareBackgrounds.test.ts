import fs from 'fs';
import path from 'path';
import {
  FORMAT_ORDER, SHARE_ART, SHARE_JESUS_ART, SHARE_JESUS_PAGE_COUNT, SHARE_JESUS_PAGE_SIZE,
  VERSE_FORMATS, findShareJesusArt, fitCard, shareCaptureDimensions, shareJesusArtUrlFor,
} from '../src/constants/shareBackgrounds';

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

  test('shareCaptureDimensions pins exact 1080px output dimensions per format', () => {
    expect(shareCaptureDimensions('square')).toEqual({ width: 1080, height: 1080 });
    expect(shareCaptureDimensions('portrait')).toEqual({ width: 1080, height: 1620 });
    expect(shareCaptureDimensions('story')).toEqual({ width: 1080, height: 1920 });
    expect(shareCaptureDimensions('wallpaper')).toEqual({ width: 1080, height: 2340 });
  });

  test('curated Jesus artworks fill 3 exact 4x2 pages and route landscape vs portrait cuts by format', () => {
    expect(SHARE_JESUS_ART).toHaveLength(24);
    expect(SHARE_JESUS_PAGE_SIZE).toBe(8);
    expect(SHARE_JESUS_PAGE_COUNT).toBe(3);

    const ids = SHARE_JESUS_ART.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    // No collision with bundled scenic ids
    for (const a of SHARE_ART) expect(findShareJesusArt(a.id)).toBeUndefined();

    for (const a of SHARE_JESUS_ART) {
      expect(findShareJesusArt(a.id)).toBe(a);
      expect(shareJesusArtUrlFor(a, 'square')).toBe(a.landscapeUrl);
      expect(shareJesusArtUrlFor(a, 'portrait')).toBe(a.portraitUrl);
      expect(shareJesusArtUrlFor(a, 'story')).toBe(a.portraitUrl);
      expect(shareJesusArtUrlFor(a, 'wallpaper')).toBe(a.portraitUrl);
      expect(a.landscapeUrl).toMatch(/^https:\/\/covers\.everlandapps\.com\/illustrations\/share\/v1\/.*-land\.jpg$/);
      expect(a.portraitUrl).toMatch(/^https:\/\/covers\.everlandapps\.com\/illustrations\/share\/v1\/.*-port\.jpg$/);
      expect(a.thumbUrl).toMatch(/^https:\/\/covers\.everlandapps\.com\/illustrations\/share\/v1\/.*-thumb\.jpg$/);
    }
  });

  test('ShareVerseSheet format strip avoids horizontal-ScrollView justifyContent:center clipping bug', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'ShareVerseSheet.tsx'), 'utf8');
    const chipsBlock = src.match(/chips:\s*\{[\s\S]*?\},/)?.[0] ?? '';
    expect(chipsBlock).toBeTruthy();
    expect(chipsBlock).not.toMatch(/justifyContent\s*:\s*['"]center['"]/);
    expect(chipsBlock).toContain('paddingHorizontal: P + 4');
    const scrollBlock = src.match(/chipsScroll:\s*\{[\s\S]*?\},/)?.[0] ?? '';
    expect(scrollBlock).toContain('marginHorizontal: -(P + 4)');
    expect(scrollBlock).toContain("overflow: 'hidden'");
  });
});
