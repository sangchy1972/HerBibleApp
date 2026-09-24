// Localized section labels for the daily verse card and prayer flow.
// The upstream JSON only ships the per-verse content (text, meditation,
// action_step, prayer); the framing labels around them ("Verse of the Day",
// "Reflection", etc.) live here so a translation update doesn't need a
// content republish.

import type { LanguageCode } from '../state/TranslationsContext';

export interface DailyLabels {
  verseOfDay: string;
  verseOfNight: string;
  meditationTitle: string;
  prayerTitle: string;
}

const LABELS: Record<LanguageCode, DailyLabels> = {
  en: {
    verseOfDay: 'Verse of the Day',
    verseOfNight: 'Verse of the Night',
    meditationTitle: 'Reflection',
    prayerTitle: 'Closing Prayer',
  },
  'zh-Hans': {
    verseOfDay: '今日经文',
    verseOfNight: '今夜经文',
    meditationTitle: '默想',
    prayerTitle: '结束祷告',
  },
  'zh-Hant': {
    verseOfDay: '今日經文',
    verseOfNight: '今夜經文',
    meditationTitle: '默想',
    prayerTitle: '結束禱告',
  },
  de: {
    verseOfDay: 'Vers des Tages',
    verseOfNight: 'Vers des Abends',
    meditationTitle: 'Betrachtung',
    prayerTitle: 'Abschlussgebet',
  },
  fr: {
    verseOfDay: 'Verset du jour',
    verseOfNight: 'Verset du soir',
    meditationTitle: 'Méditation',
    prayerTitle: 'Prière de clôture',
  },
  es: {
    verseOfDay: 'Versículo del día',
    verseOfNight: 'Versículo de la noche',
    meditationTitle: 'Meditación',
    prayerTitle: 'Oración final',
  },
  pt: {
    verseOfDay: 'Versículo do dia',
    verseOfNight: 'Versículo da noite',
    meditationTitle: 'Meditação',
    prayerTitle: 'Oração final',
  },
};

export function dailyLabels(code: LanguageCode): DailyLabels {
  return LABELS[code] || LABELS.en;
}
