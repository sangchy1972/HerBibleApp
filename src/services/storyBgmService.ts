import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Dedicated Bible Story background music (6 verified CC0/Public Domain ~72s
// instrumental loops hosted on covers.everlandapps.com/story-bgm/v1/).
// Distinct from the daily Prayer BGM set so story reading stays fresh.
export const STORY_BGM_CDN_BASE = 'https://covers.everlandapps.com/story-bgm/v1';
export const STORY_BGM_MANIFEST_URL = `${STORY_BGM_CDN_BASE}/manifest.json`;

export interface StoryBgmTrack {
  id: string;
  file: string;
  instrument: string;
  duration_sec: number;
  bytes: number;
}

export interface StoryBgmManifest {
  version: number;
  generated_at: string;
  base_path: string;
  tracks: StoryBgmTrack[];
}

// Built-in fallback list matching v1 manifest so offline / first-launch reads
// can resolve a track URL immediately even before manifest.json refreshes.
export const DEFAULT_STORY_BGM_TRACKS: readonly StoryBgmTrack[] = [
  { id: 'story-harp-orlando',     file: 'story-harp-orlando.m4a',     instrument: 'Solo Harp',       duration_sec: 72, bytes: 663552 },
  { id: 'story-guitar-lullaby',   file: 'story-guitar-lullaby.m4a',   instrument: 'Acoustic Guitar', duration_sec: 72, bytes: 663552 },
  { id: 'story-cello-prelude',    file: 'story-cello-prelude.m4a',    instrument: 'Solo Cello',      duration_sec: 72, bytes: 663552 },
  { id: 'story-flute-morning',    file: 'story-flute-morning.m4a',    instrument: 'Flute & Strings', duration_sec: 72, bytes: 663552 },
  { id: 'story-piano-gnossienne', file: 'story-piano-gnossienne.m4a', instrument: 'Minimal Piano',   duration_sec: 72, bytes: 663552 },
  { id: 'story-piano-moonlight',  file: 'story-piano-moonlight.m4a',  instrument: 'Night Piano',     duration_sec: 72, bytes: 663552 },
];

const MANIFEST_CACHE_KEY = 'story-bgm:manifest:v1';
const CACHE_DIR = FileSystem.cacheDirectory ? `${FileSystem.cacheDirectory}story-bgm-v1/` : null;
const FETCH_TIMEOUT_MS = 10_000;

const inflight = new Map<string, Promise<string | null>>();

export function storyBgmRemoteUrl(file: string): string {
  return `${STORY_BGM_CDN_BASE}/${encodeURIComponent(file)}`;
}

export function storyBgmLocalPath(file: string): string | null {
  return CACHE_DIR ? `${CACHE_DIR}${file}` : null;
}

/** Deterministically pick a track for a story slot (1-based episode number or
 *  hash of string id) so each episode keeps a consistent signature mood while
 *  rotating across all available instruments. */
export function pickStoryBgmTrack(
  storyKey: number | string,
  tracks: readonly StoryBgmTrack[] = DEFAULT_STORY_BGM_TRACKS,
): StoryBgmTrack {
  const list = tracks.length > 0 ? tracks : DEFAULT_STORY_BGM_TRACKS;
  if (typeof storyKey === 'number' && Number.isFinite(storyKey)) {
    const idx = Math.abs(Math.floor(storyKey) - 1) % list.length;
    return list[idx];
  }
  const s = String(storyKey);
  const exact = list.find(t => t.id === s);
  if (exact) return exact;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0;
  return list[Math.abs(h) % list.length];
}

/** Read cached manifest (instant) or fall back to bundled default list. */
export async function readCachedStoryBgmTracks(): Promise<readonly StoryBgmTrack[]> {
  try {
    const raw = await AsyncStorage.getItem(MANIFEST_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoryBgmManifest>;
      if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
        return parsed.tracks;
      }
    }
  } catch { /* fall through to bundled defaults */ }
  return DEFAULT_STORY_BGM_TRACKS;
}

/** Refresh manifest from R2 CDN (best-effort; never throws). */
export async function refreshStoryBgmManifest(): Promise<readonly StoryBgmTrack[]> {
  const ctl = new AbortController();
  const id = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(STORY_BGM_MANIFEST_URL, { signal: ctl.signal });
    if (!res.ok) return await readCachedStoryBgmTracks();
    const data = await res.json() as Partial<StoryBgmManifest>;
    if (Array.isArray(data.tracks) && data.tracks.length > 0) {
      await AsyncStorage.setItem(MANIFEST_CACHE_KEY, JSON.stringify(data)).catch(() => {});
      return data.tracks;
    }
  } catch { /* offline or timeout — use cached */ }
  finally { clearTimeout(id); }
  return await readCachedStoryBgmTracks();
}

/** Return the local file:// URI if already cached on disk, else null. */
export async function getCachedStoryBgmUri(file: string): Promise<string | null> {
  const dest = storyBgmLocalPath(file);
  if (!dest) return null;
  try {
    const info = await FileSystem.getInfoAsync(dest);
    if (info.exists && (info.size ?? 0) > 1024) return dest;
  } catch { /* treat as miss */ }
  return null;
}

/** Ensure a track is cached on disk for glitch-free offline looping; returns
 *  the local file:// URI on success or null on failure (caller can still
 *  stream from `storyBgmRemoteUrl(file)`). Deduplicates concurrent calls. */
export async function ensureStoryBgmCached(file: string): Promise<string | null> {
  const existing = await getCachedStoryBgmUri(file);
  if (existing) return existing;
  const dest = storyBgmLocalPath(file);
  if (!dest || !CACHE_DIR) return null;

  const running = inflight.get(file);
  if (running) return running;

  const work = (async () => {
    const tmp = `${dest}.tmp`;
    try {
      await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true }).catch(() => {});
      const res = await FileSystem.downloadAsync(storyBgmRemoteUrl(file), tmp);
      const ctype = String(res.headers?.['content-type'] ?? res.headers?.['Content-Type'] ?? '').toLowerCase();
      if (res.status >= 200 && res.status < 300 && !ctype.includes('text/html')) {
        const info = await FileSystem.getInfoAsync(tmp);
        if (info.exists && (info.size ?? 0) > 10_000) {
          // iOS throws if destination exists (e.g. truncated old file).
          await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
          await FileSystem.moveAsync({ from: tmp, to: dest });
          return dest;
        }
      }
      await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    } catch {
      await FileSystem.deleteAsync(tmp, { idempotent: true }).catch(() => {});
    }
    return null;
  })().finally(() => { inflight.delete(file); });

  inflight.set(file, work);
  return work;
}

/** Resolve the best playable `{ uri }` source for a story: local cached file
 *  when present, otherwise direct R2 CDN URL while kicking off background disk
 *  caching so subsequent listens are 100% offline-instant. */
export async function resolveStoryBgmSource(
  storyKey: number | string,
  tracks?: readonly StoryBgmTrack[],
): Promise<{ uri: string; track: StoryBgmTrack; cached: boolean }> {
  const list = tracks ?? await readCachedStoryBgmTracks();
  const track = pickStoryBgmTrack(storyKey, list);
  const local = await getCachedStoryBgmUri(track.file);
  if (local) return { uri: local, track, cached: true };
  // Kick off background cache without blocking instant playback start.
  ensureStoryBgmCached(track.file).catch(() => {});
  return { uri: storyBgmRemoteUrl(track.file), track, cached: false };
}
