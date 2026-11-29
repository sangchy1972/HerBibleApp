import { RED_LETTER_VERSES } from '../constants/redLetterData';

export interface RedLetterSegment {
  text: string;
  red: boolean;
}

/**
 * True if `(bookSlug, chapter, verse)` contains direct spoken words of Jesus
 * according to the canonical Red Letter coordinate table.
 */
export function isRedLetterVerse(bookSlug: string, chapter: number, verse: number): boolean {
  const book = RED_LETTER_VERSES[bookSlug];
  if (!book) return false;
  const specs = book[chapter];
  if (!specs) return false;
  for (const spec of specs) {
    if (typeof spec === 'number') {
      if (spec === verse) return true;
    } else if (verse >= spec[0] && verse <= spec[1]) {
      return true;
    }
  }
  return false;
}

// Pairs of opening/closing quotation marks found across our 7 languages:
//   - English / Spanish / Portuguese: “...” or "..."
//   - Chinese (Simplified / Traditional): 「...」 or “...”
//   - French: «...»
//   - German: „...“ or »...«
const QUOTE_RE = /(“[^”]+”|"[^"]+"|「[^」]+」|『[^』]+』|«[^»]+»|„[^“]+“|»[^«]+«)/g;

/**
 * Split a verse into normal vs red-letter spans.
 *
 * - Non-red-letter verses return a single `{ text, red: false }` segment.
 * - Red-letter verses in modern/quoted editions (BSB, CUV, PDT, LSG, Luther…)
 *   highlight quoted speech segments when framing narrative surrounds them
 *   (e.g. `Jesus answered, “I am the way...”`).
 * - Red-letter verses without quotation marks (e.g. KJV, or pure-speech
 *   continuation verses inside long discourses like Matt 5-7 / John 14-17)
 *   render the full verse in red, matching classic Red Letter Bibles.
 */
export function splitRedLetterSegments(
  bookSlug: string,
  chapter: number,
  verse: number,
  text: string,
): RedLetterSegment[] {
  if (!text) return [];
  if (!isRedLetterVerse(bookSlug, chapter, verse)) {
    return [{ text, red: false }];
  }

  const matches = [...text.matchAll(QUOTE_RE)];
  if (matches.length === 0) {
    return [{ text, red: true }];
  }

  const segments: RedLetterSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), red: false });
    }
    segments.push({ text: m[0], red: true });
    cursor = end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), red: false });
  }
  return segments;
}
