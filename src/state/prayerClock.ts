// ONE evening boundary for the whole app (owner 2026-09-13: the morning prayer
// is startable all day, the evening opens at 18:00). Every surface that asks
// "is it morning or evening right now" reads it here — the home's initial tab
// and its evening gate, the widget / deep-link entry, the notification router
// and the hourly verse banners' morning/evening split. That split was 15:00
// until 2026-10-01: a 15:30 banner carried the EVENING slot and its tap opened
// the evening prayer three hours before the home would have let her start it
// (owner: "我今日应该只完成了一半的 pray，应该得到的是树苗").
export const EVENING_STARTS_HOUR = 18;

export type PrayerKind = 'morning' | 'evening';

/** The prayer the clock says it is time for. */
export function prayerKindAt(d: Date = new Date()): PrayerKind {
  return d.getHours() < EVENING_STARTS_HOUR ? 'morning' : 'evening';
}

/** "HH:MM" of a clock time — the shape a notification carries as `data.fire`. */
export function hmOf(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
