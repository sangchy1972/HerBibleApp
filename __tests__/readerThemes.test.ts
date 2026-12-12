import fs from 'fs';
import path from 'path';
import {
  isReaderThemeId,
  readerThemePalette,
  QUICK_READER_THEMES,
  READER_THEMES,
  type ReaderThemeId,
} from '../src/constants/readerThemes';
import { HL_COLORS, getHighlightStyle } from '../src/constants/highlightColors';
import { EDITIONS, audioCompanionEdition, editionById } from '../src/constants/editions';

function parseColor(color: string): [number, number, number, number] {
  const rgba = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (rgba) {
    return [+rgba[1], +rgba[2], +rgba[3], rgba[4] === undefined ? 1 : +rgba[4]];
  }
  const clean = color.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
    1,
  ];
}

function compositeOver(fg: string, bg: string): [number, number, number] {
  const [r, g, b, a] = parseColor(fg);
  const [br, bgc, bb] = parseColor(bg);
  return [a * r + (1 - a) * br, a * g + (1 - a) * bgc, a * b + (1 - a) * bb];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const chan = [r, g, b].map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
}

function contrastRatio(rgb1: [number, number, number], rgb2: [number, number, number]): number {
  const l1 = relativeLuminance(rgb1);
  const l2 = relativeLuminance(rgb2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function hslSaturation([r, g, b]: [number, number, number]): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === min) return 0;
  const l = (max + min) / 2;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

describe('readerThemes', () => {
  it('resolves valid ids and falls back to default for unknown values', () => {
    expect(isReaderThemeId('dark')).toBe(true);
    expect(isReaderThemeId('cream')).toBe(true);
    expect(isReaderThemeId('unknown')).toBe(false);
    expect(readerThemePalette('dark').isDark).toBe(true);
    expect(readerThemePalette('cream').isDark).toBe(false);
    expect(readerThemePalette('bogus').id).toBe('default');
  });

  it('exposes Light, Sepia, and Dark quick presets for Settings', () => {
    expect(QUICK_READER_THEMES.map(t => t.id)).toEqual(['default', 'cream', 'dark']);
  });

  it('keeps prev/next chapter nav buttons >= 7:1 WCAG AAA contrast across all 6 reader themes', () => {
    for (const id of Object.keys(READER_THEMES) as ReaderThemeId[]) {
      const p = READER_THEMES[id];
      const btnBg = compositeOver(p.navBtnBg, p.bg);
      const iconRgb = compositeOver(p.navBtnIcon, p.bg);
      expect(contrastRatio(iconRgb, btnBg)).toBeGreaterThanOrEqual(7.0);
    }
    // Dark theme nav button must be dark-frosted, never near-white
    const darkNavBg = compositeOver(READER_THEMES.dark.navBtnBg, READER_THEMES.dark.bg);
    expect(relativeLuminance(darkNavBg)).toBeLessThan(0.1);
  });

  it('renders pure, high-chroma dark-mode highlights with >= 7:1 text contrast and legible verse numbers', () => {
    const dark = READER_THEMES.dark;
    const whiteRgb: [number, number, number] = [255, 255, 255];
    const txtRgb = compositeOver(dark.txt, dark.bg);

    for (const c of HL_COLORS) {
      const darkStyle = getHighlightStyle(c.name, true);
      expect(darkStyle).toBeDefined();
      expect(darkStyle!.accent).toBeTruthy();
      expect(darkStyle!.verseNum).toBeTruthy();

      const compBg = compositeOver(darkStyle!.bg, dark.bg);
      // True vivid hue — prevents grey/muddy pastel wash on #1A1620
      expect(hslSaturation(compBg)).toBeGreaterThanOrEqual(0.4);
      // Crisp night-reading legibility for white + warm-white text + verse num
      expect(contrastRatio(whiteRgb, compBg)).toBeGreaterThanOrEqual(8.0);
      expect(contrastRatio(txtRgb, compBg)).toBeGreaterThanOrEqual(7.0);
      expect(contrastRatio(compositeOver(darkStyle!.verseNum!, dark.bg), compBg)).toBeGreaterThanOrEqual(6.0);

      // Light mode continues returning the classic pastel tokens
      const lightStyle = getHighlightStyle(c.name, false);
      expect(lightStyle?.bg).toBe(c.bg);
      expect(lightStyle?.dot).toBe(c.dot);
      expect(lightStyle?.accent).toBeUndefined();
    }
  });

  it('wires theme-aware chapter nav buttons and dark-mode highlight lookup in BibleScreen', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'screens', 'BibleScreen.tsx'), 'utf8');
    expect(src).toContain('getHighlightStyle(hl, TH.isDark)');
    expect(src).toContain('backgroundColor: TH.navBtnBg');
    expect(src).toContain('color={canPrev ? TH.navBtnIcon : TH.navBtnIconDisabled}');
    expect(src).toContain('color={canNext ? TH.navBtnIcon : TH.navBtnIconDisabled}');
  });
});

describe('audioCompanionEdition', () => {
  it('returns the narrated classic companion for modern editions without audio', () => {
    expect(audioCompanionEdition(editionById('en-bsb'))?.id).toBe('en');
    expect(audioCompanionEdition(editionById('es-pddpt'))?.id).toBe('es');
    expect(audioCompanionEdition(editionById('es-bes'))?.id).toBe('es');
    expect(audioCompanionEdition(editionById('pt-blivre'))?.id).toBe('pt');
  });

  it('returns null when the edition already has audio or no language companion exists', () => {
    expect(audioCompanionEdition(editionById('en'))).toBeNull();
    expect(audioCompanionEdition(editionById('zh-Hans'))).toBeNull();
    expect(audioCompanionEdition(editionById('de'))).toBeNull();
    expect(audioCompanionEdition(editionById('fr'))).toBeNull();
    expect(EDITIONS.filter(e => e.audio).every(e => audioCompanionEdition(e) === null)).toBe(true);
  });
});
