// iOS type scale (owner 2026-09-17: "iOS text is a little small — every font
// size +5%"). Android is untouched.
//
// HOW: every StyleSheet.create() in the process is wrapped at startup (index.ts
// imports this module right after the Intl polyfill, before App and therefore
// before any module-scope StyleSheet.create runs) and scales `fontSize` and
// `lineHeight` — both, so leading stays proportional. ~760 of the app's ~790
// text sizes live in stylesheets and need no edit; the handful of INLINE
// sizes (a reader's user-chosen size, a few `style={{ fontSize }}`) call
// scaleFont(). Share-card art (VerseCardArt, BadgeCardArt, MysteryCardArt,
// PaintingShareArt, WidgetPreview) is pixel-tuned imagery and stays as is.
//
// Third-party stylesheets are scaled too (react-navigation headers etc.) —
// "all text" was the ask, and the app draws its own chrome anyway.
// Never hand-scale a size in a stylesheet to "match iOS": change the factor.
import { Platform, StyleSheet } from 'react-native';

export const IOS_TYPE_SCALE = 1.05;
const TEXT_METRICS = ['fontSize', 'lineHeight'] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** PURE: a StyleSheet.create() argument with every numeric fontSize /
 *  lineHeight multiplied by `factor`. Untouched styles keep their identity. */
export function scaleTextStyles<T extends Record<string, unknown>>(styles: T, factor: number): T {
  if (!styles || typeof styles !== 'object') return styles;
  const out: Record<string, unknown> = {};
  for (const name of Object.keys(styles)) {
    const style = styles[name] as Record<string, unknown> | null | undefined;
    if (!style || typeof style !== 'object') { out[name] = style; continue; }
    let copy: Record<string, unknown> | null = null;
    for (const key of TEXT_METRICS) {
      const v = style[key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        copy ??= { ...style };
        copy[key] = round2(v * factor);
      }
    }
    out[name] = copy ?? style;
  }
  return out as T;
}

/** An inline size (not in a stylesheet): scaled on iOS, as given elsewhere. */
export function scaleFont(n: number): number {
  return Platform.OS === 'ios' ? round2(n * IOS_TYPE_SCALE) : n;
}

let installed = false;
export function installIosTypeScale(): void {
  if (installed || Platform.OS !== 'ios') return;
  const sheet = StyleSheet as unknown as { create?: (s: Record<string, unknown>) => unknown };
  if (typeof sheet?.create !== 'function') return;
  installed = true;
  const create = sheet.create.bind(StyleSheet);
  sheet.create = (styles) => create(scaleTextStyles(styles, IOS_TYPE_SCALE));
}

installIosTypeScale();
