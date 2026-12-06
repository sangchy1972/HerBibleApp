import fs from 'node:fs';
import path from 'node:path';

// Mock expo-file-system, expo-asset, and verifiedDownload before importing module under test.
const mockFiles = new Map<string, { exists: boolean; size: number; uri: string }>();

jest.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    name: string;
    constructor(...parts: any[]) {
      const joined = parts.map((p) => (typeof p === 'string' ? p : p?.uri ?? '')).join('/');
      this.uri = `file://${joined}`;
      this.name = String(parts[parts.length - 1] ?? '');
    }
    get exists() {
      return mockFiles.get(this.uri)?.exists ?? false;
    }
    get size() {
      return mockFiles.get(this.uri)?.size ?? 0;
    }
  }
  return {
    File: MockFile,
    Paths: { cache: '/mock-cache' },
  };
});

const mockDownloadAsync = jest.fn(async () => {});
let mockAssetLocalUri: string | null = 'file:///mock-bundle/audio-default.m4a';

jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: jest.fn(() => ({
      get localUri() {
        return mockAssetLocalUri;
      },
      downloadAsync: mockDownloadAsync,
    })),
  },
}));

const mockDownloadIfMissing = jest.fn();
jest.mock('../verifiedDownload', () => ({
  downloadIfMissing: (...args: any[]) => mockDownloadIfMissing(...args),
}));

import {
  BUNDLED_PIANO_AUDIO,
  NIGHT_AMBIENT_TRACKS,
  NIGHT_AUDIO_CDN_BASE,
  reflectionPairForDay,
  sleepFadeVolume,
} from '../../constants/nightSanctuary';
import {
  NIGHT_AUDIO_CACHE_SUBDIR,
  __resetNightAudioCacheForTest,
  cachedNightAudioUri,
  ensureNightAudioCached,
  resolveNightTrackSource,
} from '../nightAudioCache';

describe('Night Sanctuary audio assets & verified cache', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockFiles.clear();
    mockDownloadIfMissing.mockReset();
    mockDownloadAsync.mockClear();
    mockAssetLocalUri = 'file:///mock-bundle/audio-default.m4a';
    __resetNightAudioCacheForTest();
    global.fetch = jest.fn() as any;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('ships a real non-silent bundled fallback piano file (> 50 KB, never the 1 KB silent placeholder)', () => {
    const pianoPath = path.resolve(__dirname, '../../../assets/prayer-bg/audio-default.m4a');
    const stat = fs.statSync(pianoPath);
    expect(stat.size).toBeGreaterThan(50_000);
  });

  it('configures 1 free piano track + 4 premium R2 v2 ambient tracks with cache filenames', () => {
    expect(NIGHT_AUDIO_CDN_BASE).toBe('https://audio.everlandapps.com/night/v2/ambient');
    expect(NIGHT_AMBIENT_TRACKS).toHaveLength(5);

    const free = NIGHT_AMBIENT_TRACKS[0];
    expect(free.id).toBe('peaceful_piano');
    expect(free.premium).toBe(false);
    expect(free.remoteUrl).toBeNull();
    expect(free.cacheFilename).toBeNull();

    const paid = NIGHT_AMBIENT_TRACKS.slice(1);
    for (const track of paid) {
      expect(track.premium).toBe(true);
      expect(track.remoteUrl).toMatch(/^https:\/\/audio\.everlandapps\.com\/night\/v2\/ambient\/[a-z_]+\.mp3$/);
      expect(track.cacheFilename).toMatch(/^[a-z_]+\.mp3$/);
    }
  });

  it('resolves free Peaceful Piano to cached evening audio when available, or real bundled piano when null', async () => {
    const piano = NIGHT_AMBIENT_TRACKS[0];
    const cachedEvening = { uri: 'file:///cache/prayer-audio2/evening/ambient-piano.m4a' };

    const withEvening = await resolveNightTrackSource(piano, cachedEvening);
    expect(withEvening).toEqual({ ok: true, source: cachedEvening, fromCache: true });

    const offlineFirstLaunch = await resolveNightTrackSource(piano, null);
    expect(offlineFirstLaunch).toEqual({
      ok: true,
      source: { uri: 'file:///mock-bundle/audio-default.m4a' },
      fromCache: true,
    });

    // If Asset.fromModule yields no localUri (e.g. Android raw resource), falls back to raw module id.
    mockAssetLocalUri = null;
    const rawFallback = await resolveNightTrackSource(piano, null);
    expect(rawFallback).toEqual({
      ok: true,
      source: BUNDLED_PIANO_AUDIO,
      fromCache: true,
    });
    expect(mockDownloadAsync).toHaveBeenCalledTimes(1);
  });

  it('returns cached local file:// immediately for paid track without hitting network', async () => {
    const rain = NIGHT_AMBIENT_TRACKS[1];
    const expectedUri = `file:///mock-cache/${NIGHT_AUDIO_CACHE_SUBDIR}/${rain.cacheFilename}`;
    mockFiles.set(expectedUri, { exists: true, size: 840_769, uri: expectedUri });

    expect(cachedNightAudioUri(rain.cacheFilename)).toBe(expectedUri);

    const res = await resolveNightTrackSource(rain, null);
    expect(res).toEqual({ ok: true, source: { uri: expectedUri }, fromCache: true });
    expect(mockDownloadIfMissing).not.toHaveBeenCalled();
  });

  it('downloads and deduplicates concurrent cache misses for a paid track', async () => {
    const fireplace = NIGHT_AMBIENT_TRACKS[2];
    const expectedUri = `file:///mock-cache/${NIGHT_AUDIO_CACHE_SUBDIR}/${fireplace.cacheFilename}`;

    let releaseDownload!: (ok: boolean) => void;
    mockDownloadIfMissing.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          releaseDownload = (ok: boolean) => {
            if (ok) mockFiles.set(expectedUri, { exists: true, size: 540_779, uri: expectedUri });
            resolve(ok);
          };
        }),
    );

    const p1 = ensureNightAudioCached(fireplace.remoteUrl!, fireplace.cacheFilename!);
    const p2 = ensureNightAudioCached(fireplace.remoteUrl!, fireplace.cacheFilename!);
    expect(mockDownloadIfMissing).toHaveBeenCalledTimes(1);

    releaseDownload(true);
    const [u1, u2] = await Promise.all([p1, p2]);
    expect(u1).toBe(expectedUri);
    expect(u2).toBe(expectedUri);
  });

  it('falls back to live HTTPS stream if disk cache fails but CDN is reachable', async () => {
    const stream = NIGHT_AMBIENT_TRACKS[3];
    mockDownloadIfMissing.mockResolvedValue(false);
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200 });

    const res = await resolveNightTrackSource(stream, null);
    expect(res).toEqual({
      ok: true,
      source: { uri: stream.remoteUrl },
      fromCache: false,
    });
  });

  it('returns offline error instead of playing silence when both cache and network fail', async () => {
    const wind = NIGHT_AMBIENT_TRACKS[4];
    mockDownloadIfMissing.mockResolvedValue(false);
    (global.fetch as jest.Mock).mockRejectedValue(new Error('Network request failed'));

    const res = await resolveNightTrackSource(wind, null);
    expect(res).toEqual({ ok: false, reason: 'offline' });
  });

  it('computes smooth 15-second linear sleep timer fade-out and deterministic daily reflections', () => {
    expect(sleepFadeVolume(60)).toBe(1);
    expect(sleepFadeVolume(15)).toBe(1);
    expect(sleepFadeVolume(7.5)).toBeCloseTo(0.5);
    expect(sleepFadeVolume(0)).toBe(0);
    expect(sleepFadeVolume(-5)).toBe(0);

    const p0 = reflectionPairForDay(0);
    const p3 = reflectionPairForDay(3);
    expect(p0).toEqual(p3);
  });
});
