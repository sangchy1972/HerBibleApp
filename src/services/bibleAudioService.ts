// Bible narration fetcher. The MP3 itself is streamed by expo-audio directly
// from `bibleAudioUrl(...)` — this service only handles the auxiliary
// per-verse timestamps JSON, which gets cached in AsyncStorage so karaoke-
// style highlighting is instant on revisit.
//
// Timestamps schema (verified live against the bucket):
//   {
//     audio_file: "1.mp3",
//     audio_duration_sec: 228.576,
//     verses: [{ verse: 1, start: 0.0, end: 6.696 }, …]
//   }
//
// The reader can binary-search this array on every `expo-audio` status
// update to figure out the active verse without re-fetching.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bibleAudioUrl, bibleAudioTimestampsUrl } from '../constants/bibleAudioCdn';

export interface VerseTimestamp {
  verse: number;
  start: number;   // seconds
  end: number;     // seconds
}

export interface ChapterTimestamps {
  audio_file?: string;
  audio_duration_sec?: number;
  verses: VerseTimestamp[];
}

// v2 (2026-06): cache version bumped when English switched from TTS to the
// human-read narration — the old cached TTS timestamps don't line up with
// the new audio, and this cache is cache-FIRST (never revalidates), so
// without the bump existing users would keep stale highlight timings
// forever. Old `bible-audio:ts:…` (unversioned) entries are simply orphaned.
const cacheKey = (lang: string, bookSlug: string, chapter: number) =>
  `bible-audio:ts:v2:${lang}:${bookSlug}:${chapter}`;

/** Shape-check a sidecar before anyone binary-searches it. `verseAtTime` and
 *  the player's tick run in RENDER, so a null entry or a string `start` in a
 *  bad file would be a render error, not a silent miss — keep only entries
 *  that are numbers, in play order; an empty result reads as "no sidecar". */
export function sanitizeTimestamps(raw: unknown): ChapterTimestamps | null {
  const r = raw as Partial<ChapterTimestamps> | null;
  if (!r || !Array.isArray(r.verses)) return null;
  const verses = r.verses
    .filter((v): v is VerseTimestamp =>
      !!v && typeof v === 'object'
      && Number.isFinite((v as VerseTimestamp).verse)
      && Number.isFinite((v as VerseTimestamp).start)
      && Number.isFinite((v as VerseTimestamp).end))
    .sort((a, b) => a.start - b.start);
  if (!verses.length) return null;
  return {
    ...(typeof r.audio_file === 'string' ? { audio_file: r.audio_file } : {}),
    ...(Number.isFinite(r.audio_duration_sec) ? { audio_duration_sec: r.audio_duration_sec } : {}),
    verses,
  };
}

/** Cache-first fetch of per-verse timestamps for a chapter. */
export async function loadTimestamps(
  lang: string,
  bookSlug: string,
  chapter: number,
): Promise<ChapterTimestamps | null> {
  const key = cacheKey(lang, bookSlug, chapter);
  try {
    const cached = await AsyncStorage.getItem(key);
    if (cached) {
      // Sanitized on the way OUT too: an older build cached whatever the CDN
      // sent, and the cache never revalidates.
      try { const ts = sanitizeTimestamps(JSON.parse(cached)); if (ts) return ts; } catch {}
    }
  } catch {}
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10_000);
    let res: Response;
    try {
      res = await fetch(bibleAudioTimestampsUrl(lang, bookSlug, chapter), { signal: ctl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) return null;
    const data = sanitizeTimestamps(await res.json());
    if (data) AsyncStorage.setItem(key, JSON.stringify(data)).catch(() => {});
    return data;
  } catch {
    return null;
  }
}

/**
 * Probe whether narration exists for the given lang+book+chapter. Issues a
 * HEAD request so we don't pay the cost of downloading an MP3 just to ask
 * "does this file exist?" — the autoplay advance uses it to step over the
 * chapters the catalog lacks (EN/ES/PT gaps).
 *
 * Only DEFINITIVE answers are memoised per-process (200 → yes, 404 → no); a
 * network failure or an odd status answers `true` without memoising — an
 * unknown is not a miss, the caller simply tries to play (a real 404 there
 * just stays silent, as it would on a manual tap), and an offline moment must
 * never brand a recorded chapter as missing for the rest of the session.
 */
const existenceMemo = new Map<string, boolean>();
export async function hasAudio(
  lang: string,
  bookSlug: string,
  chapter: number,
): Promise<boolean> {
  const key = `${lang}|${bookSlug}|${chapter}`;
  if (existenceMemo.has(key)) return existenceMemo.get(key)!;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8_000);
    let res: Response;
    try {
      res = await fetch(bibleAudioUrl(lang, bookSlug, chapter), { method: 'HEAD', signal: ctl.signal });
    } finally {
      clearTimeout(timer);
    }
    if (res.ok) { existenceMemo.set(key, true); return true; }
    if (res.status === 404) { existenceMemo.set(key, false); return false; }
    return true;
  } catch {
    return true;
  }
}

/** Binary-search the active verse from a sorted timestamps array. */
export function verseAtTime(ts: ChapterTimestamps | null, seconds: number): number | null {
  if (!ts?.verses?.length) return null;
  let lo = 0, hi = ts.verses.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = ts.verses[mid];
    if (seconds < v.start) hi = mid - 1;
    else if (seconds > v.end) lo = mid + 1;
    else return v.verse;
  }
  // Past the last verse → return the last one (audio still playing the tail).
  return seconds > ts.verses[ts.verses.length - 1].end
    ? ts.verses[ts.verses.length - 1].verse
    : null;
}

// Re-export the URL builders for convenience so consumers only need this
// service file.
export { bibleAudioUrl, bibleAudioTimestampsUrl } from '../constants/bibleAudioCdn';
