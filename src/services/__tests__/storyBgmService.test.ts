import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import {
  DEFAULT_STORY_BGM_TRACKS,
  STORY_BGM_CDN_BASE,
  pickStoryBgmTrack,
  readCachedStoryBgmTracks,
  resolveStoryBgmSource,
  storyBgmRemoteUrl,
} from '../storyBgmService';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///mock-cache/',
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(() => Promise.resolve()),
  downloadAsync: jest.fn(() => Promise.resolve({ status: 200 })),
  moveAsync: jest.fn(() => Promise.resolve()),
  deleteAsync: jest.fn(() => Promise.resolve()),
}));

describe('storyBgmService', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  it('exposes 6 distinct CC0/PD story tracks separate from daily prayer BGM', () => {
    expect(DEFAULT_STORY_BGM_TRACKS).toHaveLength(6);
    const ids = new Set(DEFAULT_STORY_BGM_TRACKS.map(t => t.id));
    expect(ids.size).toBe(6);
    for (const t of DEFAULT_STORY_BGM_TRACKS) {
      expect(t.file.endsWith('.m4a')).toBe(true);
      expect(storyBgmRemoteUrl(t.file)).toBe(`${STORY_BGM_CDN_BASE}/${t.file}`);
    }
  });

  it('rotates deterministically by episode number and string id', () => {
    expect(pickStoryBgmTrack(1).id).toBe(DEFAULT_STORY_BGM_TRACKS[0].id);
    expect(pickStoryBgmTrack(2).id).toBe(DEFAULT_STORY_BGM_TRACKS[1].id);
    expect(pickStoryBgmTrack(7).id).toBe(DEFAULT_STORY_BGM_TRACKS[0].id);
    expect(pickStoryBgmTrack('ep01-hagar').id).toBe(pickStoryBgmTrack('ep01-hagar').id);
  });

  it('resolves every exact track ID 1:1 without hashing collisions', () => {
    for (const track of DEFAULT_STORY_BGM_TRACKS) {
      expect(pickStoryBgmTrack(track.id).id).toBe(track.id);
    }
  });

  it('returns cached local file URI when present on disk', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValueOnce({ exists: true, size: 650000 });
    const res = await resolveStoryBgmSource(1);
    expect(res.cached).toBe(true);
    expect(res.uri).toBe(`file:///mock-cache/story-bgm-v1/${DEFAULT_STORY_BGM_TRACKS[0].file}`);
  });

  it('streams from R2 CDN immediately on cache miss and kicks off background caching', async () => {
    (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({ exists: false, size: 0 });
    const res = await resolveStoryBgmSource(2);
    expect(res.cached).toBe(false);
    expect(res.uri).toBe(`${STORY_BGM_CDN_BASE}/${DEFAULT_STORY_BGM_TRACKS[1].file}`);
    await new Promise(r => setImmediate(r));
    expect(FileSystem.downloadAsync).toHaveBeenCalled();
  });

  it('falls back gracefully to bundled defaults when manifest cache is empty', async () => {
    const tracks = await readCachedStoryBgmTracks();
    expect(tracks).toEqual(DEFAULT_STORY_BGM_TRACKS);
  });
});
