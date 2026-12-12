// Shared highlight-color palette. Single source of truth — any UI that
// renders a highlight swatch (BibleScreen verse toolbar, PlanDayWalk
// verse-popup, ProfileScreen highlights list) imports this list so
// adding a sixth color OR re-tinting an existing one is one-file work.
//
// Each entry carries:
//   • `name`         — id stored on the highlight record + saved to AsyncStorage
//                      via HighlightsContext; must stay stable across releases.
//   • `bg`           — translucent pastel fill for light/tinted reading surfaces.
//   • `dot`          — opaque swatch circle rendered on light surfaces.
//   • `darkBg`       — high-chroma jewel fill calibrated for dark reading mode
//                      (#1A1620) so hues stay pure (no grey wash) while keeping
//                      white Scripture text at >= 7.0:1 WCAG AAA contrast.
//   • `darkDot`      — vibrant swatch circle for the dark-mode color picker.
//   • `darkAccent`   — crisp left-edge hue bar paired with `darkBg` at night.
//   • `darkVerseNum` — harmonized high-contrast verse number ink on `darkBg`.

export interface HighlightColor {
  name: string;
  bg: string;
  dot: string;
  darkBg: string;
  darkDot: string;
  darkAccent: string;
  darkVerseNum: string;
}

export const HL_COLORS: HighlightColor[] = [
  {
    name: 'rose',
    bg: 'rgba(245,194,213,0.55)',
    dot: '#F5C2D5',
    darkBg: 'rgba(244,63,126,0.34)',
    darkDot: '#FF6B9D',
    darkAccent: '#FF6B9D',
    darkVerseNum: '#FFA8C6',
  },
  {
    name: 'lav',
    bg: 'rgba(203,192,232,0.55)',
    dot: '#CBC0E8',
    darkBg: 'rgba(157,92,255,0.35)',
    darkDot: '#B784FF',
    darkAccent: '#B784FF',
    darkVerseNum: '#D7BCFF',
  },
  {
    name: 'amber',
    bg: 'rgba(244,221,158,0.55)',
    dot: '#F4DD9E',
    darkBg: 'rgba(255,182,0,0.33)',
    darkDot: '#FFC436',
    darkAccent: '#FFC436',
    darkVerseNum: '#FFE082',
  },
  {
    name: 'sage',
    bg: 'rgba(186,224,198,0.55)',
    dot: '#BAE0C6',
    darkBg: 'rgba(34,214,124,0.31)',
    darkDot: '#44E094',
    darkAccent: '#44E094',
    darkVerseNum: '#90F5C2',
  },
  {
    name: 'sky',
    bg: 'rgba(184,210,238,0.55)',
    dot: '#B8D2EE',
    darkBg: 'rgba(38,150,255,0.34)',
    darkDot: '#54AEFF',
    darkAccent: '#54AEFF',
    darkVerseNum: '#9BD0FF',
  },
];

// Convenience lookup — pass the persisted color name, get back the full
// HighlightColor record (or undefined if the name's been retired).
const BY_NAME = new Map(HL_COLORS.map(c => [c.name, c]));
export function getHighlightColor(name: string | undefined | null): HighlightColor | undefined {
  if (!name) return undefined;
  return BY_NAME.get(name);
}

export interface ResolvedHighlightStyle {
  bg: string;
  dot: string;
  accent?: string;
  verseNum?: string;
}

/** Resolve theme-appropriate highlight tokens for light vs dark reading surfaces. */
export function getHighlightStyle(
  name: string | undefined | null,
  isDark: boolean,
): ResolvedHighlightStyle | undefined {
  const entry = getHighlightColor(name);
  if (!entry) return undefined;
  if (isDark) {
    return {
      bg: entry.darkBg,
      dot: entry.darkDot,
      accent: entry.darkAccent,
      verseNum: entry.darkVerseNum,
    };
  }
  return {
    bg: entry.bg,
    dot: entry.dot,
  };
}
