import { localeFor } from '../../i18n/locale';
import type { UILanguageCode } from '../../state/UILanguageContext';

// Date labels for the prayer journal — one place, so a card, the detail sheet
// and the Profile card can never disagree on how a day is written.

export function ymdToDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);      // by parts — `new Date(str)` would read a bare date as UTC
}

/** "Sep 21, 2026" style; accepts an ISO stamp or a local YYYY-MM-DD. */
export function prayerDateLabel(value: string, lang: UILanguageCode): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? ymdToDate(value) : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(localeFor(lang), sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
}

/** Longer form for the stepper: "Wed, Sep 24". */
export function prayerDayLabel(ymd: string, lang: UILanguageCode): string {
  return ymdToDate(ymd).toLocaleDateString(localeFor(lang), { weekday: 'short', month: 'short', day: 'numeric' });
}
