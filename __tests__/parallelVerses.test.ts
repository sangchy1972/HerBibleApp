import {
  alignParallelVerses,
  parallelChapterKey,
  resolveParallelAccess,
  secondaryChaptersNeeded,
} from '../src/services/parallelVerses';
import { defaultSecondaryEdition, editionShortLabel } from '../src/state/parallelPrefs';
import { editionById } from '../src/constants/editions';

describe('Parallel / Compare Versions (v1.8.0 A1.1)', () => {
  it('enforces the 1-chapter free preview gate and unlocks all chapters for Premium', () => {
    const ch1 = parallelChapterKey('john', 3);
    const ch2 = parallelChapterKey('john', 4);

    // Premium always unlocked
    expect(resolveParallelAccess({ isPremium: true, previewChapterKey: null, currentChapterKey: ch1 })).toBe('unlocked');
    expect(resolveParallelAccess({ isPremium: true, previewChapterKey: ch1, currentChapterKey: ch2 })).toBe('unlocked');

    // Free user: 1st chapter starts preview, stays active on that chapter, paywall on 2nd chapter
    expect(resolveParallelAccess({ isPremium: false, previewChapterKey: null, currentChapterKey: ch1 })).toBe('preview_available');
    expect(resolveParallelAccess({ isPremium: false, previewChapterKey: ch1, currentChapterKey: ch1 })).toBe('preview_active');
    expect(resolveParallelAccess({ isPremium: false, previewChapterKey: ch1, currentChapterKey: ch2 })).toBe('paywall');
  });

  it('aligns KJV and Luther 1912 Psalms with +1 and +2 Hebrew superscription offsets', () => {
    // Psalm 51: Luther has +2 offset (KJV 51:1 -> Luther 51:3)
    const kjv = [
      { verse: 1, text: 'Have mercy upon me, O God' },
      { verse: 2, text: 'Wash me throughly from mine iniquity' },
    ];
    const luther = [
      { verse: 1, text: 'Ein Psalm Davids' },
      { verse: 2, text: 'da der Prophet Nathan zu ihm kam' },
      { verse: 3, text: 'Gott, sei mir gnädig nach deiner Güte' },
      { verse: 4, text: 'Wasche mich wohl von meiner Missetat' },
    ];
    const map = alignParallelVerses('en', 'de', 'psalms', 51, kjv, { 51: luther });
    expect(map.get(1)?.text).toBe('Gott, sei mir gnädig nach deiner Güte');
    expect(map.get(1)?.secondaryVerse).toBe(3);
    expect(map.get(2)?.text).toBe('Wasche mich wohl von meiner Missetat');
    expect(map.get(2)?.secondaryVerse).toBe(4);

    // Reverse direction (Luther primary -> KJV secondary): superscription v1/v2 have no KJV verse
    const rev = alignParallelVerses('de', 'en', 'psalms', 51, luther, { 51: kjv });
    expect(rev.has(1)).toBe(false);
    expect(rev.has(2)).toBe(false);
    expect(rev.get(3)?.text).toBe('Have mercy upon me, O God');
    expect(rev.get(4)?.text).toBe('Wash me throughly from mine iniquity');
  });

  it('computes cross-chapter fetches for KJV Joel 2 -> Luther Joel 2 & 3 and Malachi 4 -> Luther Malachi 3', () => {
    const joel2 = [{ verse: 27 }, { verse: 28 }, { verse: 32 }];
    expect(secondaryChaptersNeeded('en', 'de', 'joel', 2, joel2)).toEqual([2, 3]);

    const alignedJoel = alignParallelVerses('en', 'de', 'joel', 2, joel2, {
      2: [{ verse: 27, text: 'Und ihr sollt erfahren' }],
      3: [
        { verse: 1, text: 'Und nach diesem will ich meinen Geist ausgießen' },
        { verse: 5, text: 'Und soll geschehen, wer des HERRN Namen anrufen wird' },
      ],
    });
    expect(alignedJoel.get(27)?.secondaryChapter).toBe(2);
    expect(alignedJoel.get(28)?.secondaryChapter).toBe(3);
    expect(alignedJoel.get(28)?.secondaryVerse).toBe(1);
    expect(alignedJoel.get(32)?.secondaryVerse).toBe(5);

    const mal4 = [{ verse: 1 }, { verse: 6 }];
    expect(secondaryChaptersNeeded('en', 'de', 'malachi', 4, mal4)).toEqual([3]);
    const alignedMal = alignParallelVerses('en', 'de', 'malachi', 4, mal4, {
      3: [
        { verse: 19, text: 'Denn siehe, es kommt ein Tag' },
        { verse: 24, text: 'Der soll das Herz der Väter bekehren' },
      ],
    });
    expect(alignedMal.get(1)?.secondaryVerse).toBe(19);
    expect(alignedMal.get(6)?.secondaryVerse).toBe(24);
  });

  it('picks sensible default secondary editions and short labels', () => {
    expect(defaultSecondaryEdition(editionById('en-bsb'))).toBe('en');
    expect(defaultSecondaryEdition(editionById('en'))).toBe('en-bsb');
    expect(defaultSecondaryEdition(editionById('es-pddpt'))).toBe('es-ntbt');
    expect(defaultSecondaryEdition(editionById('es-ntbt'))).toBe('es-pddpt');
    expect(defaultSecondaryEdition(editionById('pt-blivre'))).toBe('pt');
    expect(defaultSecondaryEdition(editionById('zh-Hans'))).toBe('en-bsb');
    expect(editionShortLabel('en-bsb')).toBe('BSB');
    expect(editionShortLabel('en')).toBe('KJV');
    expect(editionShortLabel('es-ntbt')).toBe('NTBT');
  });
});
