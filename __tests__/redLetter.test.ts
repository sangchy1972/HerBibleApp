import { READER_THEMES, type ReaderThemeId } from '../src/constants/readerThemes';
import { isRedLetterVerse, splitRedLetterSegments } from '../src/services/redLetter';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('Words of Jesus in Red (v1.8.0 A1.2)', () => {
  it('identifies canonical Words of Jesus across Gospels, Acts, Epistles, and Revelation', () => {
    expect(isRedLetterVerse('matthew', 5, 3)).toBe(true);
    expect(isRedLetterVerse('matthew', 6, 9)).toBe(true);
    expect(isRedLetterVerse('mark', 1, 15)).toBe(true);
    expect(isRedLetterVerse('luke', 23, 34)).toBe(true);
    expect(isRedLetterVerse('john', 3, 16)).toBe(true);
    expect(isRedLetterVerse('john', 14, 6)).toBe(true);
    expect(isRedLetterVerse('acts', 9, 4)).toBe(true);
    expect(isRedLetterVerse('i-corinthians', 11, 24)).toBe(true);
    expect(isRedLetterVerse('ii-corinthians', 12, 9)).toBe(true);
    expect(isRedLetterVerse('revelation-of-john', 3, 20)).toBe(true);
    expect(isRedLetterVerse('revelation-of-john', 22, 20)).toBe(true);
  });

  it('returns false for OT books and narrative-only NT verses', () => {
    expect(isRedLetterVerse('genesis', 1, 1)).toBe(false);
    expect(isRedLetterVerse('psalms', 23, 1)).toBe(false);
    expect(isRedLetterVerse('john', 1, 1)).toBe(false);
    expect(isRedLetterVerse('john', 11, 35)).toBe(false);
    expect(isRedLetterVerse('romans', 8, 28)).toBe(false);
  });

  it('colors only quoted speech spans in mixed verses and full verse when unquoted (KJV)', () => {
    const quotedEn = splitRedLetterSegments(
      'john', 14, 6,
      'Jesus answered, “I am the way and the truth and the life.”',
    );
    expect(quotedEn).toEqual([
      { text: 'Jesus answered, ', red: false },
      { text: '“I am the way and the truth and the life.”', red: true },
    ]);

    const quotedZh = splitRedLetterSegments(
      'john', 14, 6,
      '耶稣说：「我就是道路、真理、生命。」',
    );
    expect(quotedZh).toEqual([
      { text: '耶稣说：', red: false },
      { text: '「我就是道路、真理、生命。」', red: true },
    ]);

    const unquotedKjv = splitRedLetterSegments(
      'john', 14, 6,
      'Jesus saith unto him, I am the way, the truth, and the life.',
    );
    expect(unquotedKjv).toEqual([
      { text: 'Jesus saith unto him, I am the way, the truth, and the life.', red: true },
    ]);

    const narrative = splitRedLetterSegments('john', 1, 1, 'In the beginning was the Word.');
    expect(narrative).toEqual([{ text: 'In the beginning was the Word.', red: false }]);
  });

  it('meets WCAG AA >= 4.5:1 contrast for redLetter ink on both bg and surface across all 6 reader themes', () => {
    for (const id of Object.keys(READER_THEMES) as ReaderThemeId[]) {
      const p = READER_THEMES[id];
      expect(contrastRatio(p.redLetter, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.redLetter, p.surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
