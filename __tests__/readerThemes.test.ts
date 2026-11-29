import { isReaderThemeId, readerThemePalette, QUICK_READER_THEMES } from '../src/constants/readerThemes';
import { EDITIONS, audioCompanionEdition, editionById } from '../src/constants/editions';

describe('readerThemes', () => {
  it('resolves valid ids and falls back to default for unknown values', () => {
    expect(isReaderThemeId('dark')).toBe(true);
    expect(isReaderThemeId('cream')).toBe(true);
    expect(isReaderThemeId('unknown')).toBe(false);
    expect(readerThemePalette('dark').isDark).toBe(true);
    expect(readerThemePalette('cream').isDark).toBe(false);
    expect(readerThemePalette('bogus').id).toBe('default');
  });

  it('exposes Light, Sepia, and Dark quick presets for Settings', () => {
    expect(QUICK_READER_THEMES.map(t => t.id)).toEqual(['default', 'cream', 'dark']);
  });
});

describe('audioCompanionEdition', () => {
  it('returns the narrated classic companion for modern editions without audio', () => {
    expect(audioCompanionEdition(editionById('en-bsb'))?.id).toBe('en');
    expect(audioCompanionEdition(editionById('es-pddpt'))?.id).toBe('es');
    expect(audioCompanionEdition(editionById('es-bes'))?.id).toBe('es');
    expect(audioCompanionEdition(editionById('pt-blivre'))?.id).toBe('pt');
  });

  it('returns null when the edition already has audio or no language companion exists', () => {
    expect(audioCompanionEdition(editionById('en'))).toBeNull();
    expect(audioCompanionEdition(editionById('zh-Hans'))).toBeNull();
    expect(audioCompanionEdition(editionById('de'))).toBeNull();
    expect(audioCompanionEdition(editionById('fr'))).toBeNull();
    expect(EDITIONS.filter(e => e.audio).every(e => audioCompanionEdition(e) === null)).toBe(true);
  });
});
