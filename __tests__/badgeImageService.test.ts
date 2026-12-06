// Unit tests for badgeImageService (HEAD-guard, CF transform fallback memo,
// truncated-file rejection, and safe disk cache behavior).

const mockFiles = new Map<string, { exists: boolean; size: number; uri: string }>();
let downloadBehavior: (url: string, targetKey: string) => Promise<void> = async (_url, key) => {
  mockFiles.set(key, { exists: true, size: 4096, uri: `file:///cache/${key}` });
};

jest.mock('react-native', () => ({
  PixelRatio: { get: () => 3 },
}));

jest.mock('expo-file-system', () => {
  class Directory {
    path: string;
    exists = true;
    constructor(_base: string, sub: string) { this.path = sub; }
    create() { this.exists = true; }
  }
  class File {
    key: string;
    parentDirectory: Directory;
    constructor(dir: Directory, name: string) {
      this.parentDirectory = dir;
      this.key = `${dir.path}/${name}`;
    }
    get exists() { return mockFiles.get(this.key)?.exists ?? false; }
    get size() { return mockFiles.get(this.key)?.size ?? 0; }
    get uri() { return mockFiles.get(this.key)?.uri ?? `file:///cache/${this.key}`; }
    delete() { mockFiles.delete(this.key); }
    static async downloadFileAsync(url: string, target: File) {
      await downloadBehavior(url, target.key);
    }
  }
  return { File, Directory, Paths: { cache: 'file:///cache' } };
});

import {
  cachedBadgeUri,
  downloadBadge,
  isBadgeMissingOnCdn,
  __resetBadgeServiceForTest,
} from '../src/services/badgeImageService';

describe('badgeImageService', () => {
  const origFetch = global.fetch;

  beforeEach(() => {
    mockFiles.clear();
    __resetBadgeServiceForTest();
    downloadBehavior = async (_url, key) => {
      mockFiles.set(key, { exists: true, size: 4096, uri: `file:///cache/${key}` });
    };
  });

  afterAll(() => {
    global.fetch = origFetch;
  });

  test('rejects 0-byte / truncated cached files and re-downloads cleanly', async () => {
    mockFiles.set('badge-images:v3/prayer-streak7.png', {
      exists: true,
      size: 0,
      uri: 'file:///cache/badge-images:v3/prayer-streak7.png',
    });
    expect(cachedBadgeUri('prayer.streak7')).toBeNull();

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) },
    }) as any;

    const ok = await downloadBadge('prayer.streak7');
    expect(ok).toBe(true);
    expect(cachedBadgeUri('prayer.streak7')).toBe('file:///cache/badge-images:v3/prayer-streak7.png');
  });

  test('falls back to original R2 URL when CF transform returns 404 and skips CF on subsequent badges', async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.includes('/cdn-cgi/image/')) {
        return { ok: false, status: 404, headers: { get: () => 'text/html' } };
      }
      return { ok: true, status: 200, headers: { get: () => 'image/png' } };
    });
    global.fetch = fetchMock as any;

    expect(await downloadBadge('prayer.streak3')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 CF 404 + 1 original 200

    fetchMock.mockClear();
    expect(await downloadBadge('prayer.streak14')).toBe(true);
    // Second badge skips the broken CF transform URL immediately.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('/cdn-cgi/image/');
  });

  test('does not poison cache when download writes an empty file', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'image/png' },
    }) as any;
    downloadBehavior = async (_url, key) => {
      mockFiles.set(key, { exists: true, size: 12, uri: `file:///cache/${key}` });
    };

    expect(await downloadBadge('plan.first')).toBe(false);
    expect(cachedBadgeUri('plan.first')).toBeNull();
  });

  test('returns false cleanly on transient network errors without disabling CF transforms', async () => {
    const fetchMock = jest.fn().mockRejectedValue(new Error('network down'));
    global.fetch = fetchMock as any;
    expect(await downloadBadge('note.first')).toBe(false);

    // Next call once network recovers should still try CF transform first.
    const okFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'image/png' },
    });
    global.fetch = okFetch as any;
    expect(await downloadBadge('note.first')).toBe(true);
    expect(String(okFetch.mock.calls[0][0])).toContain('/cdn-cgi/image/');
    expect(isBadgeMissingOnCdn('note.first')).toBe(false);
  });

  test('marks definitive HTTP 404 on untransformed origin as missing this session', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: { get: () => 'text/html' },
    }) as any;

    expect(await downloadBadge('story.season1')).toBe(false);
    expect(isBadgeMissingOnCdn('story.season1')).toBe(true);
  });
});
