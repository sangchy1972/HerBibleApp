const files = new Map<string, { exists: boolean; size: number }>();
jest.mock('expo-file-system', () => ({
  Paths: { cache: '/cache' },
  File: class {
    uri: string;
    constructor(...parts: string[]) { this.uri = 'file://' + parts.join('/'); }
    get exists() { return files.get(this.uri)?.exists ?? false; }
    get size() { return files.get(this.uri)?.size ?? 0; }
  },
}));
const download = jest.fn(async (_url: string, target: { uri: string }) => {
  files.set(target.uri, { exists: true, size: 1234 });
  return true;
});
jest.mock('../verifiedDownload', () => ({ downloadIfMissing: (url: string, target: { uri: string }) => download(url, target) }));

import { cachedArtUri, ensureArtCached, subscribeArtCache } from '../puzzleArtCache';
import { QUIZ_ART, FIRST_ART_ID } from '../../constants/quizArt';

const remote = QUIZ_ART.find(a => a.id !== FIRST_ART_ID)!;
const bundled = QUIZ_ART.find(a => a.id === FIRST_ART_ID)!;

beforeEach(() => { files.clear(); download.mockClear(); });

describe('puzzleArtCache', () => {
  it('reports nothing cached until a verified download lands, then the file uri', async () => {
    expect(cachedArtUri('full', remote)).toBeNull();
    const uri = await ensureArtCached('full', remote);
    expect(uri).toBe(`file:///cache/puzzle-art/full/${remote.id}.jpg`);
    expect(cachedArtUri('full', remote)).toBe(uri);
    expect(download).toHaveBeenCalledTimes(1);
    expect(download.mock.calls[0][0]).toBe(`https://quiz.everlandapps.com/v1/art/full/${remote.id}.jpg`);
  });

  it('dedupes concurrent requests for the same file and notifies subscribers once', async () => {
    const seen: string[] = [];
    const unsub = subscribeArtCache(k => seen.push(k));
    const [a, b] = await Promise.all([ensureArtCached('thumb', remote), ensureArtCached('thumb', remote)]);
    expect(a).toBe(b);
    expect(download).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([`thumb/${remote.id}`]);
    unsub();
  });

  it('never downloads the bundled first painting', async () => {
    expect(await ensureArtCached('full', bundled)).toBeNull();
    expect(cachedArtUri('full', bundled)).toBeNull();
    expect(download).not.toHaveBeenCalled();
  });
});
