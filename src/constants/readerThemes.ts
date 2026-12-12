// Shared reading surface palettes used across the Bible reader, the 89-day
// Gospels & Psalms reader, and the Plan verse reader. Kept in sync with
// `bible:reader-settings:v1` so existing users keep their saved preference.
import { SCREEN_BG, TXT, TXTSUB, INK_06, LAV } from './theme';

export type ReaderThemeId = 'default' | 'cream' | 'rose' | 'sage' | 'sky' | 'dark';

export interface ReaderThemePalette {
  id: ReaderThemeId;
  bg: string;
  surface: string;
  txt: string;
  sub: string;
  dimTxt: string;
  border: string;
  /** Verse number ink on unhighlighted verses, calibrated for readability on bg. */
  verseNum: string;
  /** Floating prev/next chapter button surface + border + icon colors (>= 7:1 contrast). */
  navBtnBg: string;
  navBtnBorder: string;
  navBtnIcon: string;
  navBtnIconDisabled: string;
  /** Words-of-Jesus ink, calibrated for >= 4.5:1 WCAG AA contrast on both bg and surface. */
  redLetter: string;
  isDark: boolean;
}

export const READER_THEMES: Record<ReaderThemeId, ReaderThemePalette> = {
  default: {
    id: 'default',
    bg: SCREEN_BG,
    surface: '#FFFFFF',
    txt: TXT,
    sub: TXTSUB,
    dimTxt: 'rgba(30,27,46,0.38)',
    border: INK_06,
    verseNum: LAV,
    navBtnBg: 'rgba(255,255,255,0.95)',
    navBtnBorder: 'rgba(30,27,46,0.12)',
    navBtnIcon: TXT,
    navBtnIconDisabled: 'rgba(30,27,46,0.28)',
    redLetter: '#A81B34',
    isDark: false,
  },
  cream: {
    id: 'cream',
    bg: '#FAF6E8',
    surface: '#F4EEDB',
    txt: '#3A2E1F',
    sub: '#7A6A52',
    dimTxt: 'rgba(58,46,31,0.42)',
    border: 'rgba(58,46,31,0.10)',
    verseNum: LAV,
    navBtnBg: 'rgba(255,252,243,0.95)',
    navBtnBorder: 'rgba(58,46,31,0.14)',
    navBtnIcon: '#3A2E1F',
    navBtnIconDisabled: 'rgba(58,46,31,0.30)',
    redLetter: '#9E1A32',
    isDark: false,
  },
  rose: {
    id: 'rose',
    bg: '#FBEEEE',
    surface: '#F6E3E5',
    txt: '#4A2530',
    sub: '#876672',
    dimTxt: 'rgba(74,37,48,0.42)',
    border: 'rgba(74,37,48,0.09)',
    verseNum: LAV,
    navBtnBg: 'rgba(255,248,248,0.95)',
    navBtnBorder: 'rgba(74,37,48,0.14)',
    navBtnIcon: '#4A2530',
    navBtnIconDisabled: 'rgba(74,37,48,0.30)',
    redLetter: '#9A1730',
    isDark: false,
  },
  sage: {
    id: 'sage',
    bg: '#EAF1E6',
    surface: '#DFE9D9',
    txt: '#26331F',
    sub: '#5C6B53',
    dimTxt: 'rgba(38,51,31,0.42)',
    border: 'rgba(38,51,31,0.09)',
    verseNum: LAV,
    navBtnBg: 'rgba(247,251,245,0.95)',
    navBtnBorder: 'rgba(38,51,31,0.14)',
    navBtnIcon: '#26331F',
    navBtnIconDisabled: 'rgba(38,51,31,0.30)',
    redLetter: '#981830',
    isDark: false,
  },
  sky: {
    id: 'sky',
    bg: '#EAF2FB',
    surface: '#DDEAF8',
    txt: '#1F2F4A',
    sub: '#6B7B96',
    dimTxt: 'rgba(31,47,74,0.42)',
    border: 'rgba(31,47,74,0.09)',
    verseNum: LAV,
    navBtnBg: 'rgba(246,250,255,0.95)',
    navBtnBorder: 'rgba(31,47,74,0.14)',
    navBtnIcon: '#1F2F4A',
    navBtnIconDisabled: 'rgba(31,47,74,0.30)',
    redLetter: '#981830',
    isDark: false,
  },
  dark: {
    id: 'dark',
    bg: '#1A1620',
    surface: '#25202E',
    txt: '#F5F0EC',
    sub: '#9C95A6',
    dimTxt: 'rgba(245,240,236,0.38)',
    border: 'rgba(255,255,255,0.08)',
    verseNum: '#A994E6',
    navBtnBg: 'rgba(52,45,68,0.94)',
    navBtnBorder: 'rgba(255,255,255,0.22)',
    navBtnIcon: '#FFFFFF',
    navBtnIconDisabled: 'rgba(245,240,236,0.32)',
    redLetter: '#FF8FA0',
    isDark: true,
  },
};

export const READER_THEME_OPTS: ReadonlyArray<{ id: ReaderThemeId; color: string }> = [
  { id: 'default', color: READER_THEMES.default.bg },
  { id: 'cream',   color: READER_THEMES.cream.bg },
  { id: 'rose',    color: READER_THEMES.rose.bg },
  { id: 'sage',    color: READER_THEMES.sage.bg },
  { id: 'sky',     color: READER_THEMES.sky.bg },
  { id: 'dark',    color: READER_THEMES.dark.bg },
];

/** The three primary reading appearances surfaced in Settings (Light / Sepia / Dark). */
export const QUICK_READER_THEMES: ReadonlyArray<{ id: ReaderThemeId; labelKey: string; swatch: string }> = [
  { id: 'default', labelKey: 'settings.readingTheme.light', swatch: READER_THEMES.default.bg },
  { id: 'cream',   labelKey: 'settings.readingTheme.sepia', swatch: READER_THEMES.cream.bg },
  { id: 'dark',    labelKey: 'settings.readingTheme.dark',  swatch: READER_THEMES.dark.bg },
];

export function isReaderThemeId(v: unknown): v is ReaderThemeId {
  return typeof v === 'string' && v in READER_THEMES;
}

export function readerThemePalette(id: string | null | undefined): ReaderThemePalette {
  return isReaderThemeId(id) ? READER_THEMES[id] : READER_THEMES.default;
}
