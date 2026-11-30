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

// Pairs of outer opening/closing quotation marks found across our 7 languages:
//   - English / Spanish / Portuguese: “...” or "..."
//   - Chinese (Simplified / Traditional): 「...」 or “...” (never 『...』, which
//     CUV uses for inner OT quotes nested inside an unclosed 「... discourse)
//   - French: «...»
//   - German: „...“ or »...«
const QUOTE_RE = /(“[^”]+”|"[^"]+"|「[^」]+」|«[^»]+»|„[^“]+“|»[^«]+«)/g;
// Distinguish English/CJK opening `“` (preceded by start/space/punct) from
// German closing `“` (preceded by word/sentence-end punct and followed by space/EOL).
const OPEN_QUOTE_RE = /(?:[「«„]|(?<=^|[\s:,(—–-])“)/u;
const CLOSE_QUOTE_RE = /(?:[”」»]|(?<=[\p{L}\p{N}.!?,;:])“(?=\s|$))/u;

/**
 * Split a verse into normal vs red-letter spans.
 *
 * - Non-red-letter verses return a single `{ text, red: false }` segment.
 * - Red-letter verses in modern/quoted editions (BSB, CUV, PDT, LSG, Luther…)
 *   highlight quoted speech segments when framing narrative surrounds them
 *   (e.g. `Jesus answered, “I am the way...”`), including multi-verse speeches
 *   that open in one verse (`Jesus said, “...`) or close in a later verse
 *   (`...” Then he departed.`).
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

  // Check if an unclosed opening quote starts Jesus's speech in the trailing
  // text after the last closed match (e.g. Matt 19:18 where another speaker's
  // closed question precedes Jesus's unclosed multi-verse reply).
  const lastMatchEnd = matches.length > 0
    ? (matches[matches.length - 1].index ?? 0) + matches[matches.length - 1][0].length
    : 0;
  const tail = text.slice(lastMatchEnd);
  const openInTail = tail.search(OPEN_QUOTE_RE);

  if (matches.length === 0) {
    // Unclosed opening quote (e.g. Matt 5:21 `Jesus said, “You have heard...`)
    if (openInTail >= 0) {
      const segs: RedLetterSegment[] = [];
      if (openInTail > 0) segs.push({ text: text.slice(0, openInTail), red: false });
      segs.push({ text: text.slice(openInTail), red: true });
      return segs;
    }
    // Isolated closing quote ending a multi-verse discourse before narrative
    // (e.g. `...be it unto thee.” And he departed.`)
    const closeIdx = text.search(CLOSE_QUOTE_RE);
    if (closeIdx >= 0 && closeIdx < text.length - 1) {
      return [
        { text: text.slice(0, closeIdx + 1), red: true },
        { text: text.slice(closeIdx + 1), red: false },
      ];
    }
    return [{ text, red: true }];
  }

  // Dialogue verse where another speaker had a closed quote earlier and Jesus's
  // speech starts in the unclosed opening quote at the end of the verse:
  // color ONLY Jesus's trailing unclosed quote red, leaving the other speaker black.
  if (openInTail >= 0) {
    const startOfJesus = lastMatchEnd + openInTail;
    const segs: RedLetterSegment[] = [];
    if (startOfJesus > 0) segs.push({ text: text.slice(0, startOfJesus), red: false });
    segs.push({ text: text.slice(startOfJesus), red: true });
    return segs;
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
