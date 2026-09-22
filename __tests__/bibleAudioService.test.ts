import AsyncStorage from '@react-native-async-storage/async-storage';
import { sanitizeTimestamps, loadTimestamps, verseAtTime } from '../src/services/bibleAudioService';

// The sidecar is read in RENDER (verseAtTime, the player's tick), so the
// loader must hand out only well-formed, ordered numeric entries — a bad file
// on the CDN is a missing sidecar, never a render error.
describe('bibleAudioService: sidecar hygiene', () => {
  const good = { audio_file: '1.mp3', audio_duration_sec: 183.336, verses: [
    { verse: 1, start: 0, end: 2.28 }, { verse: 2, start: 2.28, end: 7.104 }, { verse: 3, start: 7.104, end: 9.72 },
  ] };

  it('passes a well-formed sidecar through unchanged', () => {
    expect(sanitizeTimestamps(good)).toEqual(good);
  });

  it('drops null, partial and non-numeric entries and orders the rest', () => {
    const out = sanitizeTimestamps({ verses: [
      null, { verse: 2, start: 2.28, end: 7.104 }, { verse: 'x', start: 1, end: 2 }, { verse: 1, start: '0', end: 2.28 },
      { verse: 3, start: 7.104 }, { verse: 1, start: 0, end: 2.28 }, 'junk', { verse: 4, start: NaN, end: 12 },
    ] });
    expect(out?.verses).toEqual([{ verse: 1, start: 0, end: 2.28 }, { verse: 2, start: 2.28, end: 7.104 }]);
    expect(verseAtTime(out, 3)).toBe(2);
  });

  it('reads an empty, missing or non-array verses list as no sidecar', () => {
    expect(sanitizeTimestamps(null)).toBeNull();
    expect(sanitizeTimestamps({})).toBeNull();
    expect(sanitizeTimestamps({ verses: 'abc' })).toBeNull();
    expect(sanitizeTimestamps({ verses: [null, {}] })).toBeNull();
  });

  it('sanitizes what the CDN sends and caches only the clean shape', async () => {
    await AsyncStorage.clear();
    const bad = { audio_file: '1.mp3', verses: [null, { verse: 1, start: 0, end: 2.28 }] };
    (global as { fetch?: unknown }).fetch = jest.fn(async () => ({ ok: true, json: async () => bad }));
    const ts = await loadTimestamps('zh-Hans', 'genesis', 1);
    expect(ts).toEqual({ audio_file: '1.mp3', verses: [{ verse: 1, start: 0, end: 2.28 }] });
    const cached = await AsyncStorage.getItem('bible-audio:ts:v2:zh-Hans:genesis:1');
    expect(JSON.parse(cached as string)).toEqual(ts);
  });

  it('sanitizes a cache written by an older build, and answers null on a 404', async () => {
    await AsyncStorage.setItem('bible-audio:ts:v2:en:genesis:2', JSON.stringify({ verses: [null, { verse: 1, start: 0, end: 1 }] }));
    (global as { fetch?: unknown }).fetch = jest.fn(async () => ({ ok: false, status: 404 }));
    expect(await loadTimestamps('en', 'genesis', 2)).toEqual({ verses: [{ verse: 1, start: 0, end: 1 }] });
    expect(await loadTimestamps('en', 'genesis', 3)).toBeNull();
  });
});
