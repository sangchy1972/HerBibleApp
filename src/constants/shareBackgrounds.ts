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

export type ShareLayoutMode = 'scenic' | 'postcard';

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

/** Exact export pixel dimensions for each share format — passed to captureRef so
 *  2x/3x/3.5x devices always save crisp 1080 px cards rather than 3240 px bitmaps. */
export function shareCaptureDimensions(format: VerseFormat): { width: number; height: number } {
  const { w, h } = VERSE_FORMATS[format];
  return { width: w, height: h };
}

/** Versioned R2 prefix for orientation-matched ShareVerse Jesus artworks.
 *  Each entry ships dedicated landscape (1200x800 3:2) and portrait (1080x1350 4:5
 *  or 1080x1920 9:16) cuts plus a face-safe 320x320 square picker thumbnail. */
export const SHARE_JESUS_BASE = 'https://covers.everlandapps.com/illustrations/share/v1';

export interface ShareJesusArt {
  id: string;
  mode: ShareLayoutMode;
  landscapeUrl: string;
  portraitUrl: string;
  thumbUrl: string;
}

function jesusArt(id: string, mode: ShareLayoutMode): ShareJesusArt {
  return {
    id,
    mode,
    landscapeUrl: `${SHARE_JESUS_BASE}/${id}-land.jpg`,
    portraitUrl: `${SHARE_JESUS_BASE}/${id}-port.jpg`,
    thumbUrl: `${SHARE_JESUS_BASE}/${id}-thumb.jpg`,
  };
}

/** 24 curated Jesus artworks across 3 pages of 8 tiles (4x2 picker grid).
 *  Close-up figures use `postcard` (top art window + cream editorial paper below,
 *  never text over Jesus); distant starry/waterfall scenes use `scenic`. */
export const SHARE_JESUS_ART: readonly ShareJesusArt[] = [
  // Page 1 — Signature Her Bible Picks
  jesusArt('j_embrace',       'postcard'),
  jesusArt('j_shepherd',      'postcard'),
  jesusArt('j_blossom_pink',  'postcard'),
  jesusArt('j_bible_lamp',    'postcard'),
  jesusArt('j_comfort',       'postcard'),
  jesusArt('j_radiance',      'postcard'),
  jesusArt('j_star_cross',    'scenic'),
  jesusArt('j_canyon_light',  'scenic'),
  // Page 2 — Blossoms, Mercy & Still Waters
  jesusArt('j_blossom_book',  'postcard'),
  jesusArt('j_blossom_grace', 'postcard'),
  jesusArt('j_blossom_dawn',  'postcard'),
  jesusArt('j_blossom_reach', 'postcard'),
  jesusArt('j_lift_up',       'postcard'),
  jesusArt('j_still_waters',  'postcard'),
  jesusArt('j_night_waters',  'scenic'),
  jesusArt('j_blue_falls',    'scenic'),
  // Page 3 — Morning Clouds, Community & Night Watch
  jesusArt('j_blessing',      'postcard'),
  jesusArt('j_halo_star',     'postcard'),
  jesusArt('j_child_care',    'postcard'),
  jesusArt('j_meadow_gold',   'postcard'),
  jesusArt('j_open_valley',   'postcard'),
  jesusArt('j_gentle_gaze',   'postcard'),
  jesusArt('j_emerald_falls', 'scenic'),
  jesusArt('j_star_night',    'scenic'),
];

export const SHARE_JESUS_PAGE_SIZE = 8;
export const SHARE_JESUS_PAGE_COUNT = Math.ceil(SHARE_JESUS_ART.length / SHARE_JESUS_PAGE_SIZE);

/** Selects the orientation-matched asset URL for a given output format:
 *  `square` (1:1) receives the 3:2 landscape cut; vertical formats (`portrait`,
 *  `story`, `wallpaper`) receive the 4:5 / 9:16 portrait cut. */
export function shareJesusArtUrlFor(art: ShareJesusArt, format: VerseFormat): string {
  return format === 'square' ? art.landscapeUrl : art.portraitUrl;
}

export function findShareJesusArt(id: string): ShareJesusArt | undefined {
  return SHARE_JESUS_ART.find(a => a.id === id);
}
