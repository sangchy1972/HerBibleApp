// Sequential daily pick for the prayer backgrounds (photos and music).
//
// One item per calendar day, in manifest order, wrapping at the end — every
// file gets its turn (the 2026-08-09 rule; the earlier date hash repeated
// some files before others were ever seen). `isBroken` lets the picker step
// past a file the CDN no longer serves (owner report 2026-09-12: two morning
// photos listed in the manifest 404 on R2, so the hero card went blank on
// their days). The walk is capped so a dead network — where every file
// "fails" — cannot turn into a request storm: after MAX_BROKEN_SKIPS the
// caller falls back to the bundled photo.

export const MAX_BROKEN_SKIPS = 3;

// Absolute day count for a local YYYY-MM-DD (UTC-based math → DST-immune).
export function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function pickSequential(
  list: readonly string[],
  ymd: string,
  isBroken?: (fn: string) => boolean,
  maxSkips = MAX_BROKEN_SKIPS,
): string | null {
  const n = list.length;
  if (n === 0) return null;
  const start = ((dayNumber(ymd) % n) + n) % n;
  for (let step = 0; step <= maxSkips && step < n; step++) {
    const fn = list[(start + step) % n];
    if (!isBroken || !isBroken(fn)) return fn;
  }
  return null;
}
