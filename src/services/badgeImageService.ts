import { File, Directory, Paths } from 'expo-file-system';
import { badgeUrl, badgeFileName } from '../constants/badgeImageCdn';
import { cfImage } from './cfImage';

// Achievement badge art — download-once + local cache.
//
// Badges are NOT bundled in the app binary. The first time the Achievement
// screen mounts we pull every badge PNG from the CDN into this cache dir;
// thereafter BadgeIcon renders straight from disk (offline-safe, instant).
// Files are tiny transparent PNGs, so all 72 together are only a few hundred
// KB — we keep them permanently rather than pruning.
//
// Cache key is the SUBDIR version. Bumped v1 → v2 to abandon any caches
// POISONED by the old code path: a 404 (badge not yet on the CDN at first
// prefetch) could write the 404 HTML body to the cache file, after which
// `f.exists` was true forever and the real PNG was never re-fetched — so a
// device that prefetched early showed only the handful of badges that existed
// then. v2 starts clean, and downloadBadge below now HEAD-guards every fetch
// so a non-image response is never written.
// Cache key is the SUBDIR version. Bumped v2 → v3 for the v2/badges vivid 3D
// rose-gold / champagne-gold medallion re-art pass so existing devices fetch
// the fresh art cleanly instead of serving old v1 cached PNGs.
const BADGE_CACHE_SUBDIR = 'badge-images:v3';
const HEAD_TIMEOUT_MS = 8000;
const MIN_VALID_PNG_BYTES = 100;

// Remember whether Cloudflare Image Transformations (`/cdn-cgi/image/`) works
// on the zone this session so we don't pay a wasted 404 HEAD on every badge if
// transforms are toggled off. `null` = not probed yet.
let cfTransformSupported: boolean | null = null;
// Badge IDs confirmed HTTP 404 on the untransformed CDN origin this session
// (e.g. a newly added badge whose PNG is not uploaded to R2 yet). Remembered
// per session so BadgesProvider does not re-HEAD R2 on every screen mount,
// while transient offline failures (status === 0) still retry cleanly.
const notFoundIds = new Set<string>();

export function isBadgeMissingOnCdn(id: string): boolean {
  return notFoundIds.has(id);
}

export function __resetBadgeServiceForTest(): void {
  cfTransformSupported = null;
  notFoundIds.clear();
}

function cacheDir(): Directory | null {
  try {
    return new Directory(Paths.cache, BADGE_CACHE_SUBDIR);
  } catch {
    return null;
  }
}

function cachedFile(id: string): File | null {
  const dir = cacheDir();
  if (!dir) return null;
  try {
    return new File(dir, badgeFileName(id));
  } catch {
    return null;
  }
}

// Local `file://` URI if this badge is already on disk, else null.
// Synchronous — safe to call from render.
export function cachedBadgeUri(id: string): string | null {
  const f = cachedFile(id);
  try {
    if (!f || !f.exists) return null;
    // Guard against 0-byte or truncated files left behind by an interrupted write.
    if (typeof f.size === 'number' && f.size < MIN_VALID_PNG_BYTES) return null;
    return f.uri;
  } catch {
    return null;
  }
}

async function headImageOk(url: string): Promise<{ ok: boolean; status: number }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HEAD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: ctrl.signal });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    return { ok: res.ok && ct.includes('image'), status: res.status };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

// Download one badge into the cache if it isn't there yet. Returns true once
// the file exists locally (already-cached or freshly downloaded), false on
// any failure (e.g. CDN 404 before art is deployed, or offline) — callers
// fall back to the gradient medallion in that case.
export async function downloadBadge(id: string): Promise<boolean> {
  const f = cachedFile(id);
  if (!f) return false;
  try {
    if (f.exists) {
      if (typeof f.size !== 'number' || f.size >= MIN_VALID_PNG_BYTES) return true;
      // Truncated cache entry — wipe and re-download.
      try { f.delete(); } catch {}
    }
    // Prefer the Cloudflare-resized variant (badges render ≤ ~110 dp, so a
    // 384-px transform is plenty and a fraction of the original PNG); fall
    // back to the untransformed URL when transformations aren't enabled on
    // the zone. Both candidates go through the same HEAD-guard + timeout.
    const original = badgeUrl(id);
    const transformed = cfImage(original, 120);
    const useTransform = cfTransformSupported !== false && transformed !== original;
    const candidates = useTransform ? [transformed, original] : [original];

    for (const url of candidates) {
      const isTransformed = url === transformed && transformed !== original;
      // HEAD-guard: only download when the object actually exists AND is an
      // image. Prevents a 404 body from being written into the cache file —
      // which previously made f.exists permanently true so the real PNG was
      // never re-fetched once it landed on R2.
      const head = await headImageOk(url);
      if (!head.ok) {
        // Only mark transforms unsupported on a definitive HTTP 403/404/400,
        // never on transient network errors (status === 0).
        if (isTransformed && (head.status === 400 || head.status === 403 || head.status === 404)) {
          cfTransformSupported = false;
        }
        if (!isTransformed && head.status === 404) {
          notFoundIds.add(id);
        }
        continue;
      }
      if (isTransformed) cfTransformSupported = true;
      const parent = f.parentDirectory;
      if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
      await File.downloadFileAsync(url, f);
      if (f.exists && (typeof f.size !== 'number' || f.size >= MIN_VALID_PNG_BYTES)) {
        return true;
      }
      try { if (f.exists) f.delete(); } catch {}
    }
    return false;
  } catch {
    // Clean up any half-written file so it isn't mistaken for a valid cache hit.
    try { if (f.exists) f.delete(); } catch {}
    return false;
  }
}
