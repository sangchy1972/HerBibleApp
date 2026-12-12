import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, Platform, Dimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cfImage, cfCoverImage } from '../services/cfImage';
// expo-file-system 19.x — used to mirror today's CDN audio into the app's
// cache directory so PrayerFlow plays from a local `file://` URI on the
// second+ entries (instant start, no 1-5 s CDN download wait).
import { File, Directory, Paths } from 'expo-file-system';
import { downloadIfMissing } from '../services/verifiedDownload';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import { pickSequential, IMG_CACHE_SUBDIR } from './backgroundPick';

// Hero card / PrayerFlow backgrounds render at (or near) full screen width.
const SCREEN_W = Dimensions.get('window').width;

// Manifest served at CDN root for prayer-screen + PrayerFlow backgrounds.
// Schema 1.0 — bumping `version` invalidates the cached copy in AsyncStorage.
// covers.everlandapps.com is an R2 public custom domain that serves keys
// at their raw path; we upload under `backgrounds/` so no /v1/ prefix.
const MANIFEST_URL = 'https://covers.everlandapps.com/backgrounds/manifest.json';
const STORAGE_KEY  = 'prayer-bg:manifest:v1';
// Persist the CF-transform probe result so 2nd+ launches immediately cache the
// SMALL variant (not the multi-MB original) without waiting to re-probe.
const CF_READY_KEY = 'prayer-bg:cfReady:v1';
const MANIFEST_REVALIDATE_MS = 10 * 60 * 1000;

/** Drop retired cartoon `art-*` filenames from stale AsyncStorage manifests so
 *  upgraded devices never flash deleted cartoon files before the fresh manifest lands. */
function stripRetiredCartoons(m: Manifest): Manifest {
  const clean = (arr?: string[]) => (Array.isArray(arr) ? arr.filter((fn) => !fn.startsWith('art-')) : []);
  return {
    ...m,
    images: {
      morning: clean(m.images?.morning),
      evening: clean(m.images?.evening),
    },
  };
}

interface Manifest {
  version: number;
  base_url: string;
  images: { morning: string[]; evening: string[] };
  audio:  { morning: string[]; evening: string[] };
}

export type Slot = 'morning' | 'evening';

// Image / audio sources fall back through this hierarchy:
//   1. CDN URL pulled from the daily manifest pick
//   2. Bundled APK asset (offline / first-launch / network failure)
// `image` is typed as `any` because React Native's `Image` source can be
// either `{ uri: string }` or `number` (require() handle); the consumer
// passes it through to <Image source={…} /> as-is.
interface BackgroundsState {
  /** Today's image source — pass directly to <Image source={…}>. */
  imageFor: (slot: Slot) => any;
  /** Today's audio URL or bundled module — pass to expo-audio's source. */
  audioFor: (slot: Slot) => any;
  /** True once the manifest has resolved (cached or fresh). */
  loaded: boolean;
  /**
   * Today's background as an HTTPS url COVER-CROPPED to the landscape home-screen
   * widget shape — or null when it can't be produced safely. The widget's
   * ImageWidget stretches (no scale-type) and can't read file:// uris, so it
   * needs an https, already-correct-aspect image. Returns null when Cloudflare
   * transforms aren't available (cfReady=false) so the widget falls back to its
   * bundled landscape art instead of a distorted/failed image.
   */
  widgetBgUrlFor: (slot: Slot) => string | null;
  /**
   * A consumer's <ImageBackground onError>: today's pick for this slot could
   * not be loaded (deleted from R2, corrupt, blocked). The picker steps past
   * it for the rest of the session and every consumer re-renders with the
   * next photo in the rotation — never a blank card.
   */
  reportImageFailure: (slot: Slot) => void;
}

// Target box for the widget cover-crop — ~2:1 matches the default 4×2 widget.
const WIDGET_BG_W = 384;
const WIDGET_BG_H = 192;

const Ctx = createContext<BackgroundsState | null>(null);

// Bundled APK fallbacks — keep the app usable when the CDN is unreachable
// (offline boot, blocked network, first launch before the manifest fetch
// resolves). Reuse the FollowHimScreen day/night photos (~80 KB webp each,
// already bundled) so the fallback is a real atmospheric photo — the
// previous adaptive-icon.png stopgap rendered the app icon stretched
// across the whole verse card (user-reported bug, 2026-06-07). Audio
// fallback stays null so expo-audio simply plays nothing.
const DEFAULT_MORNING_IMG = require('../../assets/follow_him_day.webp');
const DEFAULT_EVENING_IMG = require('../../assets/follow_him_night.webp');
const DEFAULT_AUDIO       = null;

// Audio cache: mirror today's CDN audio into the app's cache directory so
// subsequent entries to PrayerFlow play instantly from disk instead of
// re-downloading 1–1.6 MB over HTTPS every time. Keyed by filename, so a
// future manifest change with a new audio filename gets a fresh download
// while rotated-out filenames are pruned via pruneAudioNotIn below.
// v2 roots (2026-07-09): v1 could hold TRUNCATED files — Android streams
// downloads straight into the destination, so an interrupted transfer left a
// partial file that `exists` and then played/rendered broken forever.
// Downloads are now verified (see downloadIfMissing); purge the old roots once.
const AUDIO_CACHE_SUBDIR = 'prayer-audio2';
setTimeout(() => {
  for (const legacy of ['prayer-audio', 'prayer-bg']) {
    try { new Directory(Paths.cache, legacy).delete(); } catch { /* gone already */ }
  }
}, 4000);
function audioCacheFile(slot: Slot, fn: string): File | null {
  try {
    return new File(Paths.cache, AUDIO_CACHE_SUBDIR, slot, fn);
  } catch {
    return null;
  }
}

// Returns the first cached audio file for this slot (if any). Used only as a
// last-resort fallback when today's pick somehow isn't cached — normally the
// whole track list is cached (see the prefetch effect) so audioFor returns
// today's pick directly. Keeps music playing offline instead of silence.
function anyCachedAudio(slot: Slot): File | null {
  try {
    const dir = new Directory(Paths.cache, AUDIO_CACHE_SUBDIR, slot);
    if (!dir.exists) return null;
    for (const entry of dir.list()) {
      // Skip in-flight/stale `.part` temp files — only fully-verified
      // downloads carry their final name.
      if (entry instanceof File && !entry.name.endsWith('.part')) return entry;
    }
    return null;
  } catch {
    return null;
  }
}

// Removes cached audio files in this slot's dir that are NO LONGER in the
// manifest (rotated-out tracks). We now cache the WHOLE current track list per
// slot so the daily pick is always ready; only entries the manifest dropped
// get pruned — never the active set.
function pruneAudioNotIn(slot: Slot, keep: string[]): void {
  try {
    const dir = new Directory(Paths.cache, AUDIO_CACHE_SUBDIR, slot);
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (entry instanceof File && !keep.includes(entry.name)) {
        try { entry.delete(); } catch {}
      }
    }
  } catch {}
}

// downloadIfMissing moved to services/verifiedDownload.ts (2026-09-16) — the
// puzzle-art cache needs the same verified .part → move download.

// Background-image disk cache — mirrors the audio cache above. RN's <Image>/
// <ImageBackground> disk cache is volatile (evicted aggressively, unreliable on
// iOS), so today's hero photo re-downloaded from the CDN on many cold starts.
// We instead mirror today's SMALL transformed variant into the app cache dir and
// serve it as a local file:// URI → instant, offline-safe, persistent across
// launches. Keyed by manifest filename so a new daily pick downloads fresh while
// yesterday's is pruned. Footprint: ~2 files × ~60–150 KB.
// IMG_CACHE_SUBDIR lives in backgroundPick.ts — shared with notifBackgroundImage.
function imageCacheFile(slot: Slot, fn: string): File | null {
  try {
    return new File(Paths.cache, IMG_CACHE_SUBDIR, slot, fn);
  } catch {
    return null;
  }
}
function pruneImagesNotIn(slot: Slot, keep: string[]): void {
  try {
    const dir = new Directory(Paths.cache, IMG_CACHE_SUBDIR, slot);
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (entry instanceof File && !keep.includes(entry.name)) {
        try { entry.delete(); } catch {}
      }
    }
  } catch {}
}

// Local YYYY-MM-DD `offset` days from today (0 = today, 1 = tomorrow).
function ymdForOffset(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// NOTE: the hash-based pickers (FNV-1a of ymd + salt) were deleted on 2026-08-09,
// hash function and all. Images and audio now rotate SEQUENTIALLY — the hash's
// jump-around repeated some files before others were ever seen, which matters most
// on a short list like the audio one. Do not reintroduce it for picking.

// SEQUENTIAL rotation lives in backgroundPick.ts (pure, unit-tested): each item
// is shown in list ORDER, one per calendar day, wrapping at the end — so every
// photo/track gets its turn — and the image picker can step past a file the
// CDN no longer serves.

// HEAD status of a CDN object; 0 when the request itself failed (offline).
async function headStatus(url: string): Promise<number> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8_000);
  try {
    const r = await fetch(url, { method: 'HEAD', signal: ctl.signal });
    return r.status;
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

export function PrayerBackgroundsProvider({ children }: { children: React.ReactNode }) {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Cloudflare Image Transformations availability. Starts FALSE (serve
  // originals — the previous behaviour) and flips true only after a HEAD
  // probe confirms /cdn-cgi/image/ works on the zone. This keeps the hero
  // photos rock-solid even if the dashboard feature gets toggled off:
  // worst case we just serve the full-size original like before.
  const [cfReady, setCfReady] = useState(false);
  // Bumped each time a background photo finishes caching to disk, so the memo
  // below re-runs and imageFor starts returning the local file:// URI.
  const [imgReady, setImgReady] = useState(0);
  // Bumped each time a prayer background audio file finishes caching to disk,
  // so mounted audio screens (PrayerFlow, GospelPsalmReader, Affirmations,
  // NightSanctuary) pick up the freshly downloaded file immediately instead of
  // staying stuck on null until app restart.
  const [audioReady, setAudioReady] = useState(0);
  // Photos the CDN could not serve this session (`slot/filename`). Two of the
  // manifest's morning photos were found 404 on R2 on 2026-09-12 — on their
  // day the hero card rendered nothing but the veil. Marked from the disk-cache
  // effect (a 404/410 HEAD) and from consumers' onError; in-memory only, so a
  // repaired CDN is picked up on the next launch. The picker steps past them.
  const [brokenImages, setBrokenImages] = useState<ReadonlySet<string>>(() => new Set());
  const markImageBroken = useCallback((slot: Slot, fn: string) => {
    const key = `${slot}/${fn}`;
    setBrokenImages(prev => (prev.has(key) ? prev : new Set(prev).add(key)));
  }, []);
  const isBrokenFor = useCallback(
    (slot: Slot) => (fn: string) => brokenImages.has(`${slot}/${fn}`),
    [brokenImages],
  );
  // Hydrate the persisted CF-transform result on mount so the disk-cache effect
  // can run with the correct variant on the very first render of a 2nd+ launch.
  useEffect(() => {
    AsyncStorage.getItem(CF_READY_KEY).then(v => { if (v === '1') setCfReady(true); }).catch(() => {});
  }, []);
  // `todayYmd` ticks when the calendar day rolls over (AppState resume +
  // midnight setTimeout). Used as a memo dependency below so consumers
  // re-render and `imageFor` / `audioFor` re-pick today's filename — without
  // it, a user who resumes the app on a new day without the process being
  // killed would still see yesterday's background image and hear yesterday's
  // audio, because none of the other deps (manifest, loaded) change at
  // midnight.
  const todayYmd = useCurrentDayYmd();

  // Hydrate from AsyncStorage first (instant), then revalidate from CDN
  // (stale-while-revalidate). Also revalidates on foreground resume (throttled
  // to 10 min) and day rollover so an app left alive in memory never stays
  // pinned to a retired manifest. Uses a 5-min query bucket + explicit no-cache
  // headers so Android OkHttp cannot serve a stale cached manifest.json.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const lastManifestFetchRef = useRef(0);
  const fetchFreshManifest = useCallback((force = false) => {
    const now = Date.now();
    if (!force && now - lastManifestFetchRef.current < MANIFEST_REVALIDATE_MS) return;
    lastManifestFetchRef.current = now;
    const manifestCtl = new AbortController();
    const manifestTimer = setTimeout(() => manifestCtl.abort(), 10_000);
    const bucket = Math.floor(now / 300_000);
    fetch(`${MANIFEST_URL}?v=${bucket}`, {
      cache: 'no-cache',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      signal: manifestCtl.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh: Manifest | null) => {
        if (!mountedRef.current || !fresh || fresh.version !== 1) return;
        const cleaned = stripRetiredCartoons(fresh);
        setManifest(cleaned);
        AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned)).catch(() => {});
      })
      .catch(() => {
        // Allow retry on the next foreground resume when a fetch fails/times out.
        lastManifestFetchRef.current = 0;
      })
      .finally(() => clearTimeout(manifestTimer));
    return () => { clearTimeout(manifestTimer); manifestCtl.abort(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (cancelled) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Manifest;
          if (parsed?.version === 1) {
            const cleaned = stripRetiredCartoons(parsed);
            if ((cleaned.images.morning.length > 0) || (cleaned.images.evening.length > 0)) {
              setManifest(cleaned);
            }
          }
        } catch {}
      }
      setLoaded(true);
    }).catch(() => setLoaded(true));

    const cancelInitial = fetchFreshManifest(true);
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
        return;
      }
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTimer = setTimeout(() => {
        resumeTimer = null;
        if (mountedRef.current && AppState.currentState === 'active') fetchFreshManifest(false);
      }, 1200);
    });

    return () => {
      cancelled = true;
      cancelInitial?.();
      if (resumeTimer) clearTimeout(resumeTimer);
      sub.remove();
    };
  }, [fetchFreshManifest]);

  // Also refresh manifest on calendar day rollover so new CDN sets land without force-kill.
  useEffect(() => {
    if (lastManifestFetchRef.current > 0) fetchFreshManifest(true);
  }, [todayYmd, fetchFreshManifest]);

  // Prefetch today's morning + evening audio into the local cache as soon as
  // the manifest is available, then prune yesterday's leftovers. Cache is
  // kept to at most one file per slot — so the on-device footprint is two
  // ~1–1.5 MB m4a's at any time. Yesterday's file is only deleted AFTER the
  // new download succeeds, so an offline tomorrow keeps the user covered.
  // `todayYmd` is a dep so this re-runs on day-rollover — today's filename
  // changes, the new file gets downloaded, and
  // yesterday's leftover is cleaned up.
  useEffect(() => {
    if (!manifest) return;
    let cancelled = false;
    // Prioritize TODAY's and TOMORROW's sequential tracks first so new users
    // get today's CDN track cached immediately (~1 s) instead of 20+ concurrent
    // downloads fighting for bandwidth, then warm the remaining tracks one-by-one
    // so every daily rotation stays offline-ready. Bumps `audioReady` as soon as
    // a track lands so `audioFor` switches to it without waiting for a restart.
    let bgWarmTimer: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      const todayY = ymdForOffset(0);
      const tomorrowY = ymdForOffset(1);
      const priorityQueue: Array<{ slot: Slot; fn: string }> = [];
      const archiveQueue: Array<{ slot: Slot; fn: string }> = [];
      const seen = new Set<string>();
      const push = (into: Array<{ slot: Slot; fn: string }>, slot: Slot, fn: string | null) => {
        if (!fn) return;
        const key = `${slot}/${fn}`;
        if (seen.has(key)) return;
        seen.add(key);
        into.push({ slot, fn });
      };
      for (const slot of ['morning', 'evening'] as const) {
        const list = manifest.audio?.[slot] ?? [];
        push(priorityQueue, slot, pickSequential(list, todayY));
        push(priorityQueue, slot, pickSequential(list, tomorrowY));
      }
      for (const slot of ['morning', 'evening'] as const) {
        const list = manifest.audio?.[slot] ?? [];
        for (const fn of list) push(archiveQueue, slot, fn);
        pruneAudioNotIn(slot, list);
      }
      for (const { slot, fn } of priorityQueue) {
        if (cancelled) return;
        const target = audioCacheFile(slot, fn);
        if (!target) continue;
        const already = target.exists;
        const ok = await downloadIfMissing(`${manifest.base_url}/audio/${slot}/${fn}`, target);
        if (ok && !already && !cancelled) setAudioReady((v) => v + 1);
      }
      if (cancelled || archiveQueue.length === 0) return;
      // Defer archive BGM warm-up past the cold-start window and batch the
      // state bump once at the end instead of triggering 24 tree re-renders.
      bgWarmTimer = setTimeout(() => {
        void (async () => {
          let newlyDownloaded = false;
          for (const { slot, fn } of archiveQueue) {
            if (cancelled) return;
            const target = audioCacheFile(slot, fn);
            if (!target) continue;
            const already = target.exists;
            const ok = await downloadIfMissing(`${manifest.base_url}/audio/${slot}/${fn}`, target);
            if (ok && !already) newlyDownloaded = true;
          }
          if (newlyDownloaded && !cancelled) setAudioReady((v) => v + 1);
        })();
      }, 6_000);
    })();
    return () => { cancelled = true; if (bgWarmTimer) clearTimeout(bgWarmTimer); };
  }, [manifest, todayYmd]);

  // Mirror today's morning + evening hero photos to the DISK cache (small
  // transformed variant) so the card renders instantly from a local file:// on
  // every entry + cold start, instead of re-fetching from the CDN through RN's
  // volatile <Image> cache. Also warms the native cache via Image.prefetch as a
  // belt-and-suspenders for the very first paint. Gated on cfReady === true so
  // the cached bytes are the ~60–150 KB variant, never the multi-MB original.
  // Bumps `imgReady` on each successful cache so consumers re-pick the local
  // file (imageFor is memoized and wouldn't otherwise notice the new file).
  useEffect(() => {
    if (!manifest || cfReady !== true) return;   // wait for the probe → cache the small variant
    let cancelled = false;
    (async () => {
      for (const slot of ['morning', 'evening'] as const) {
        // `?.` and `?? []`: the manifest is CDN-pushed and only checked for
        // version === 1, then written to AsyncStorage. A push that renames or
        // drops images.evening would throw in render, white-screen the home
        // tab, AND persist — after which every launch white-screens and only
        // clearing app data recovers. Two characters against an unrecoverable
        // state. Siblings at :305 and :356 already guard this way.
        const list = manifest.images?.[slot] ?? [];
        // Cache TODAY's pick (in use now) and pre-cache TOMORROW's (so the
        // midnight rollover renders instantly instead of re-fetching). Everything
        // else is pruned — footprint stays at ≤4 tiny files, self-cleaning.
        const broken = isBrokenFor(slot);
        const todayFn = pickSequential(list, ymdForOffset(0), broken);
        const tomorrowFn = pickSequential(list, ymdForOffset(1), broken);
        const keep: string[] = [];
        for (const fn of [todayFn, tomorrowFn]) {
          if (!fn || keep.includes(fn)) continue;
          keep.push(fn);
          const originalUrl = `${manifest.base_url}/${slot}/${fn}`;
          const target = imageCacheFile(slot, fn);
          if (target && !target.exists) {
            // The manifest is hand-maintained and the bucket is not: a photo
            // deleted from R2 stays listed. Ask before downloading — a 404
            // marks it broken (the picker moves on, consumers re-render) and
            // never lets a "Object not found" body pose as a cached image.
            const status = await headStatus(originalUrl);
            if (cancelled) return;
            if (status === 404 || status === 410) { markImageBroken(slot, fn); continue; }
          }
          const displayUrl = cfImage(originalUrl, SCREEN_W);
          if (fn === todayFn) Image.prefetch(displayUrl).catch(() => {});   // warm native cache for today's first paint
          if (!target) continue;
          const already = target.exists;
          const ok = await downloadIfMissing(displayUrl, target);
          if (ok && !already && !cancelled) setImgReady(v => v + 1);
        }
        pruneImagesNotIn(slot, keep);   // keep only today + tomorrow
      }
    })();
    return () => { cancelled = true; };
  }, [manifest, todayYmd, cfReady, isBrokenFor, markImageBroken]);

  const cfReadyRef = React.useRef(false);
  cfReadyRef.current = cfReady;

  // One-shot probe: does this zone serve /cdn-cgi/image/ transforms? Uses a
  // tiny (width=64) variant of today's first manifest image as the test
  // object. When CF_READY_KEY already persisted '1' from a previous launch,
  // defer the re-verification HEAD past cold start so returning launches skip
  // an unnecessary launch-window HTTPS round-trip.
  useEffect(() => {
    if (!manifest) return;
    const fn = manifest.images?.morning?.[0];
    if (!fn) return;
    const probeUrl = cfImage(`${manifest.base_url}/morning/${fn}`, 64);
    if (probeUrl.indexOf('/cdn-cgi/') === -1) return;       // host not in transform list
    let cancelled = false;
    const runProbe = () => {
      if (cancelled) return;
      fetch(probeUrl, { method: 'HEAD' })
        .then(r => {
          if (cancelled) return;
          const ok = r.ok && (r.headers.get('content-type') || '').includes('image');
          setCfReady(ok);
          AsyncStorage.setItem(CF_READY_KEY, ok ? '1' : '0').catch(() => {});
        })
        .catch(() => { if (!cancelled) setCfReady(false); });
    };
    const timer = cfReadyRef.current ? setTimeout(runProbe, 6000) : null;
    if (!cfReadyRef.current) runProbe();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [manifest]);

  const value = useMemo<BackgroundsState>(() => ({
    loaded,
    imageFor: (slot) => {
      if (!manifest) return slot === 'morning' ? DEFAULT_MORNING_IMG : DEFAULT_EVENING_IMG;
      const fn = pickSequential(manifest.images?.[slot] ?? [], ymdForOffset(0), isBrokenFor(slot));
      if (!fn) return slot === 'morning' ? DEFAULT_MORNING_IMG : DEFAULT_EVENING_IMG;
      // 1) Local disk cache (instant, offline-safe, persists across launches) —
      //    populated by the effect above once the small variant has landed.
      const cached = imageCacheFile(slot, fn);
      if (cached && cached.exists) return { uri: cached.uri };
      // 2) CDN fallback while the cache warms. Hero card + PrayerFlow render at
      //    screen width — a 1080-px variant (~60–150 KB) replaces multi-MB
      //    originals on slow networks (once the cfReady probe confirms transforms).
      const url = `${manifest.base_url}/${slot}/${fn}`;
      return { uri: cfReady ? cfImage(url, SCREEN_W) : url };
    },
    audioFor: (slot) => {
      // Fallback chain — picks the most "ready" source so the player has
      // something to play the instant PrayerFlow mounts. Never returns a
      // remote URL: if today's pick isn't cached yet, we'd rather play a
      // local file (yesterday's leftover or the bundled APK fallback)
      // immediately than make the user stare at silence while a 1.5 MB
      // file downloads. The prefetch effect above pulls today's pick in
      // the background so the NEXT entry plays the curated track.
      //   1. Today's cached file (best — exact match, instant)
      //   2. Any cached file in this slot's dir (yesterday's leftover —
      //      keeps the music going offline on a new day)
      //   3. Cross-slot leftover (e.g. evening cache exists, user picked
      //      morning before morning ever downloaded — still better than
      //      silence; gives that "always music" feel the spec asks for)
      //   4. Bundled DEFAULT_AUDIO — guaranteed to exist from APK install,
      //      so first-launch playback is instant for every user.
      if (manifest) {
        // SEQUENTIAL, not the hash (owner 2026-08-09, who is adding more tracks).
        // `pickByDate` hashes the date, which jumps around: with a short list it
        // repeats some tracks several times before others are heard at all — the
        // exact complaint that moved the IMAGES to pickSequential. One track per
        // calendar day, in list order, wrapping at the end, so every file added to
        // the manifest gets its turn.
        const fn = pickSequential(manifest.audio?.[slot] ?? [], ymdForOffset(0));
        if (fn) {
          const cached = audioCacheFile(slot, fn);
          if (cached && cached.exists) return { uri: cached.uri };
        }
      }
      const sameSlotLeftover = anyCachedAudio(slot);
      if (sameSlotLeftover) return { uri: sameSlotLeftover.uri };
      const otherSlotLeftover = anyCachedAudio(slot === 'morning' ? 'evening' : 'morning');
      if (otherSlotLeftover) return { uri: otherSlotLeftover.uri };
      return DEFAULT_AUDIO;
    },
    widgetBgUrlFor: (slot) => {
      // Cover-crop needs Cloudflare transforms; without them the widget uses its
      // bundled landscape art (also undistorted). Never returns a file:// uri —
      // the widget's ImageWidget only accepts http/https/data/require sources.
      if (!manifest || !cfReady) return null;
      const fn = pickSequential(manifest.images?.[slot] ?? [], ymdForOffset(0), isBrokenFor(slot));
      if (!fn) return null;
      return cfCoverImage(`${manifest.base_url}/${slot}/${fn}`, WIDGET_BG_W, WIDGET_BG_H);
    },
    reportImageFailure: (slot) => {
      if (!manifest) return;
      const fn = pickSequential(manifest.images?.[slot] ?? [], ymdForOffset(0), isBrokenFor(slot));
      if (fn) markImageBroken(slot, fn);
    },
  }), [manifest, loaded, todayYmd, cfReady, imgReady, audioReady, isBrokenFor, markImageBroken]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrayerBackgrounds() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePrayerBackgrounds must be used inside PrayerBackgroundsProvider');
  return ctx;
}
