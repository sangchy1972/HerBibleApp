import { EDITIONS, editionById, defaultEditionFor } from '../src/constants/editions';
import { bibleAudioUrl, bibleAudioTimestampsUrl } from '../src/constants/bibleAudioCdn';

// The reader mounts the headphones button (and with it the floating mini
// player) ONLY when `Edition.audio` is true, so this table IS the Listen
// feature's on/off switch per text. 1.6.4 set zh-Hans to false and every
// Simplified-Chinese reader lost narration until 1.7.1.
describe('editions: the narration flag', () => {
  it('keeps Listen on for every text with a recording on the CDN', () => {
    expect(editionById('en').audio).toBe(true);       // human-read, bible_audio_7languages/EN
    expect(editionById('es').audio).toBe(true);       // bible_audio_7languages/ES
    expect(editionById('pt').audio).toBe(true);       // bible_audio_7languages/PT
    expect(editionById('zh-Hans').audio).toBe(true);  // legacy TTS set, audio/zh-Hans/<book>/<n>.mp3
  });

  it('hides Listen for the texts that have no recording', () => {
    for (const id of ['zh-Hant', 'de', 'fr'] as const) expect(editionById(id).audio).toBe(false);
    for (const e of EDITIONS) if (e.modern) expect(e.audio).toBe(false);
  });

  it('routes the Simplified-Chinese narration to the legacy layout', () => {
    expect(bibleAudioUrl('zh-Hans', 'genesis', 1))
      .toBe('https://audio.everlandapps.com/audio/zh-Hans/genesis/1.mp3');
    expect(bibleAudioTimestampsUrl('zh-Hans', 'revelation-of-john', 22))
      .toBe('https://audio.everlandapps.com/audio/zh-Hans/revelation-of-john/22.timestamps.json');
  });

  it('lands a fresh install on the modern text where one exists, else the classic', () => {
    expect(defaultEditionFor('en')).toBe('en-bsb');
    expect(defaultEditionFor('zh-Hans')).toBe('zh-Hans');
    expect(defaultEditionFor('de')).toBe('de');
  });
});
