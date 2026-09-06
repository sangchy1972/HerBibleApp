// Local-time helpers. Everything user-facing in the scheduler is aligned to the
// reader's OWN clock (spec §7 "时区"): the hourly/5-minute cron asks, for each
// profile, "what time is it for her right now?" and only fires the sends whose
// local slot has just arrived.

export interface LocalParts {
  ymd: string;       // YYYY-MM-DD in the zone
  hour: number;      // 0–23
  minute: number;
  weekday: number;   // 0 = Sunday … 6 = Saturday
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function isValidTimeZone(tz: string | null | undefined): boolean {
  if (!tz) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// Invalid or missing zone → UTC (the spec's final fallback), never a throw.
export function localParts(at: Date, timeZone: string | null | undefined): LocalParts {
  const tz = isValidTimeZone(timeZone) ? (timeZone as string) : 'UTC';
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short',
  });
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(at)) p[part.type] = part.value;
  return {
    ymd: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: Math.max(0, WEEKDAYS.indexOf(p.weekday)),
  };
}

// Spec §5 rule 3: no non-transactional mail between 22:00 and 06:00 local.
export const QUIET_START_HOUR = 22;
export const QUIET_END_HOUR = 6;     // exclusive — 06:00 is outside quiet hours
export const DEFER_TO_HOUR = 7;

export function inQuietHours(localHour: number): boolean {
  return localHour >= QUIET_START_HOUR || localHour < QUIET_END_HOUR;
}

// The next instant (≥ `from`) at which the zone's clock reads `hour`:00.
// Walks forward one hour at a time from the top of the current hour, which is
// DST-proof — a skipped or repeated hour just changes how many steps it takes.
export function nextLocalHour(from: Date, timeZone: string | null | undefined, hour: number): Date {
  const topOfHour = new Date(Math.floor(from.getTime() / 3_600_000) * 3_600_000);
  for (let i = 0; i <= 50; i++) {
    const t = new Date(topOfHour.getTime() + i * 3_600_000);
    if (t.getTime() >= from.getTime() && localParts(t, timeZone).hour === hour) return t;
  }
  return new Date(topOfHour.getTime() + 24 * 3_600_000);   // unreachable in practice
}

// YYYY-MM-DD arithmetic on calendar days (UTC math on a date-only value is
// DST-immune, same trick as the app's weeklyRecap).
export function ymdAddDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + days * 86_400_000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

export function daysBetweenYmd(a: string, b: string): number {
  const p = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86_400_000);
}
