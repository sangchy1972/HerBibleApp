import { File, Paths } from 'expo-file-system';
import { artUrl, artThumbUrl, FIRST_ART_ID, type QuizArtwork } from '../constants/quizArt';
import { downloadIfMissing } from './verifiedDownload';

// Disk cache for the puzzle paintings (owner 2026-09-16: "the painting must be
// fetched and cached while she is still on the home screen — caching one more
// image each time is fine").
//
// Why a file cache and not RN's <Image>: on the owner's phone the very same
// file that the completion screen SAVES fine never rendered through
// <Image source={{ uri }}> — RN's Android image pipeline (Fresco/OkHttp) is a
// black box we cannot retry into, while expo-file-system downloads are the
// path the loading photos and the prayer backgrounds already rely on and that
// demonstrably works there. So every painting she can reach is mirrored into
// Paths.cache/puzzle-art/<kind>/<id>.jpg ahead of time (PrefetchManager wave
// C: the painting in progress + the next one, both sizes) and rendered from
// the local file; the CDN URL stays only as the first-frame fallback while a
// download is still landing. Downloads are verified (.part → byte count →
// move, services/verifiedDownload) so a killed transfer never caches a
// truncated JPEG. Footprint: ≤ 33 × (~200 + ~30) KB ≈ 7.5 MB — small enough
// that nothing is ever pruned.
export type ArtKind = 'full' | 'thumb';
export const ART_CACHE_SUBDIR = 'puzzle-art';

function fileFor(kind: ArtKind, id: string): File {
  return new File(Paths.cache, ART_CACHE_SUBDIR, kind, `${id}.jpg`);
}

export function artRemoteUrl(kind: ArtKind, art: QuizArtwork): string {
  return kind === 'full' ? artUrl(art) : artThumbUrl(art);
}

/** file:// of the cached painting, or null when not on disk (or bundled). Sync. */
export function cachedArtUri(kind: ArtKind, art: QuizArtwork): string | null {
  if (art.id === FIRST_ART_ID) return null;
  try {
    const f = fileFor(kind, art.id);
    return f.exists && f.size > 0 ? f.uri : null;
  } catch { return null; }
}

const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<(key: string) => void>();
const keyOf = (kind: ArtKind, id: string) => `${kind}/${id}`;

/** Hear about a painting landing on disk (key = `<kind>/<id>`) — mounted
 *  images swap from the CDN URL to the file the moment it exists. */
export function subscribeArtCache(fn: (key: string) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Download once (deduped across callers) and resolve to the file:// uri, or
 *  null when the transfer failed — never throws. Bundled art resolves null. */
export function ensureArtCached(kind: ArtKind, art: QuizArtwork): Promise<string | null> {
  if (art.id === FIRST_ART_ID) return Promise.resolve(null);
  const key = keyOf(kind, art.id);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const p = (async () => {
    try {
      const target = fileFor(kind, art.id);
      const ok = await downloadIfMissing(artRemoteUrl(kind, art), target);
      if (!ok) return null;
      const uri = target.uri;
      listeners.forEach(fn => { try { fn(key); } catch { /* a listener must not break the rest */ } });
      return uri;
    } catch { return null; }
    finally { inFlight.delete(key); }
  })();
  inFlight.set(key, p);
  return p;
}

/** Warm both sizes of each painting, one file at a time (never a burst). */
export async function prefetchArt(arts: readonly QuizArtwork[]): Promise<void> {
  for (const art of arts) {
    for (const kind of ['thumb', 'full'] as const) {
      if (cachedArtUri(kind, art)) continue;
      await ensureArtCached(kind, art);
      await new Promise(r => setTimeout(r, 60));
    }
  }
}
