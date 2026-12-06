import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';
import { BUNDLED_PIANO_AUDIO, type NightAmbientTrack } from '../constants/nightSanctuary';
import { downloadIfMissing } from './verifiedDownload';

// Disk-backed verified audio cache for Night Sanctuary ambient tracks.
//
// Why local caching matters:
//   1. Paying users tapping Night Rain / Warm Fireplace / Still Waters /
//      Evening Breeze get instant, gapless, offline-safe playback from `file://`
//      once cached (total footprint for all 4 loops is only ~2.9 MB).
//   2. Deduplicates concurrent downloads per filename (e.g. background prefetch
//      + user tap) so two `downloadIfMissing` calls never clobber the same `.part`.
//   3. Guarantees Peaceful Piano (Free) NEVER resolves to silence: it prefers
//      today's cached devotional evening piano and falls back to the real 45s
//      bundled piano loop `BUNDLED_PIANO_AUDIO` (0 ms, 100% offline-safe).

export const NIGHT_AUDIO_CACHE_SUBDIR = 'night-ambient-v2';

export type NightAudioResolution =
  | { ok: true; source: any; fromCache: boolean }
  | { ok: false; reason: 'offline' };

const inflight = new Map<string, Promise<string | null>>();

function cacheFileFor(filename: string): File | null {
  try {
    return new File(Paths.cache, NIGHT_AUDIO_CACHE_SUBDIR, filename);
  } catch {
    return null;
  }
}

/** Synchronous cache lookup — returns a verified local `file://` URI or null. */
export function cachedNightAudioUri(filename: string | null): string | null {
  if (!filename) return null;
  const f = cacheFileFor(filename);
  if (!f) return null;
  try {
    if (f.exists && (f.size ?? 0) > 0) return f.uri;
  } catch { /* ignore fs errors */ }
  return null;
}

/** Deduplicated verified download into `Paths.cache/night-ambient-v2/<filename>`. */
export function ensureNightAudioCached(url: string, filename: string): Promise<string | null> {
  const hit = cachedNightAudioUri(filename);
  if (hit) return Promise.resolve(hit);

  const existing = inflight.get(filename);
  if (existing) return existing;

  const target = cacheFileFor(filename);
  if (!target) return Promise.resolve(null);

  const task = downloadIfMissing(url, target)
    .then((ok) => {
      if (ok && target.exists && (target.size ?? 0) > 0) return target.uri;
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflight.delete(filename);
    });

  inflight.set(filename, task);
  return task;
}

async function isReachableRemote(url: string): Promise<boolean> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller?.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Resolves a bundled `require(...)` audio asset to a ready local URI when
 * needed (e.g. Dev Client / EAS Update where `asset.localUri` starts null),
 * falling back to the raw asset id (which Android raw resources & iOS bundle
 * handle natively).
 */
export async function resolveBundledAudioAsset(assetModule: number): Promise<any> {
  try {
    const asset = Asset.fromModule(assetModule);
    if (!asset.localUri) {
      await asset.downloadAsync();
    }
    if (asset.localUri) return { uri: asset.localUri };
  } catch { /* fall back to raw module id */ }
  return assetModule;
}

/**
 * Resolves a Night Sanctuary track to a guaranteed-playable expo-audio source:
 *   - Free Peaceful Piano → cached evening devotional piano or real bundled 45s piano (never fails).
 *   - Paid remote loops  → local verified `file://` cache (downloading if needed);
 *     falls back to direct HTTPS stream only if reachable when disk cache fails;
 *     otherwise returns `{ ok: false, reason: 'offline' }` so UI can show a real retry state.
 */
export async function resolveNightTrackSource(
  track: NightAmbientTrack,
  eveningBgAudio: any,
): Promise<NightAudioResolution> {
  if (!track.remoteUrl || !track.cacheFilename) {
    if (eveningBgAudio) {
      return { ok: true, source: eveningBgAudio, fromCache: true };
    }
    const bundled = await resolveBundledAudioAsset(BUNDLED_PIANO_AUDIO);
    return {
      ok: true,
      source: bundled,
      fromCache: true,
    };
  }

  const localUri = await ensureNightAudioCached(track.remoteUrl, track.cacheFilename);
  if (localUri) {
    return { ok: true, source: { uri: localUri }, fromCache: true };
  }

  // Disk cache failed (e.g. full storage) — verify the CDN is reachable before
  // offering a live HTTPS stream, so offline devices surface a clear error
  // instead of pretending to play silence.
  if (await isReachableRemote(track.remoteUrl)) {
    return { ok: true, source: { uri: track.remoteUrl }, fromCache: false };
  }

  return { ok: false, reason: 'offline' };
}

/** Gently pre-warms remote tracks sequentially in the background for Premium users. */
export function prefetchNightTracks(tracks: readonly NightAmbientTrack[]): void {
  void (async () => {
    for (const track of tracks) {
      if (!track.remoteUrl || !track.cacheFilename) continue;
      if (cachedNightAudioUri(track.cacheFilename)) continue;
      await ensureNightAudioCached(track.remoteUrl, track.cacheFilename);
    }
  })();
}

export function __resetNightAudioCacheForTest(): void {
  inflight.clear();
}
