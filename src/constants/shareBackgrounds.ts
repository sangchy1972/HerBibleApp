import type { ImageSourcePropType } from 'react-native';

// The verse-card studio's pure parts (components/ShareVerseSheet renders them):
// the three card sizes, the fit maths for the live preview, and the bundled
// backgrounds she can put behind a verse — art the app already ships (the
// prayer heroes and the weekly-recap scenes), so the picker costs no new bytes.

export type VerseFormat = 'square' | 'portrait' | 'story' | 'wallpaper';

export const VERSE_FORMATS: Record<VerseFormat, { w: number; h: number; ratio: string }> = {
  square:    { w: 1080, h: 1080, ratio: '1:1' },
  portrait:  { w: 1080, h: 1620, ratio: '2:3' },
  story:     { w: 1080, h: 1920, ratio: '9:16' },
  wallpaper: { w: 1080, h: 2340, ratio: '9:19.5' },
};

export const FORMAT_ORDER: readonly VerseFormat[] = ['square', 'portrait', 'story', 'wallpaper'];

/** The largest card of `format` that fits a maxW × maxH box, in points. */
export function fitCard(format: VerseFormat, maxW: number, maxH: number): { width: number; height: number } {
  const { w, h } = VERSE_FORMATS[format];
  const width = Math.max(1, Math.floor(Math.min(maxW, (maxH * w) / h)));
  return { width, height: Math.round((width * h) / w) };
}

export interface ShareArt { id: string; source: ImageSourcePropType }

/** Tile order in the picker. Ids ride on the `share` analytics event as `bg`. */
export const SHARE_ART: readonly ShareArt[] = [
  { id: 'dawn',   source: require('../../assets/follow_him_day.webp') },
  { id: 'dusk',   source: require('../../assets/follow_him_night.webp') },
  { id: 'path',   source: require('../../assets/recap/bg-stats.jpg') },
  { id: 'hill',   source: require('../../assets/recap/bg-sheet.jpg') },
  { id: 'meadow', source: require('../../assets/recap/bg-persona.jpg') },
  { id: 'steps',  source: require('../../assets/recap/bg-days.jpg') },
];
