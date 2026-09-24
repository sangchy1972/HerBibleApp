// Text rules for the mood-verse card (docs/handoff-mood-verses-engineering.md
// §3). Pure — no React Native imports — because scripts/build_mood_verses.mjs
// runs the same code over the local corpus to prove every one of the 900 × 11
// texts comes out clean before the data ships.

/** A single canonical coordinate as the pool writes it: "psalms 4:8". */
export interface VerseCoord { slug: string; chapter: number; verse: number }

export function parseCoord(ref: string | undefined): VerseCoord | null {
  if (typeof ref !== 'string') return null;
  const m = /^([a-z-]+) (\d+):(\d+)$/.exec(ref.trim());
  if (!m) return null;
  return { slug: m[1], chapter: Number(m[2]), verse: Number(m[3]) };
}

/** §3.2 — a Psalm title, a Hebrew-letter heading or an all-caps first word
 *  the corpus keeps INSIDE verse 1; the pool carries the exact prefix and
 *  its replacement per edition and local coordinate. */
export function applyLead(text: string, fix: readonly [string, string] | undefined): string {
  if (!fix) return text;
  return text.startsWith(fix[0]) ? fix[1] + text.slice(fix[0].length) : text;
}

const QUOTE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['“', '”'], ['‘', '’'], ['「', '」'], ['『', '』'], ['«', '»'],
];

function count(s: string, ch: string): number {
  let n = 0;
  for (const c of s) if (c === ch) n += 1;
  return n;
}

// A quote left open or closed by the excerpt boundary (… be still.” / 「…
// without its closer). Only the lone one at the edge goes; balanced pairs
// inside the verse stay.
function dropUnbalancedEdgeQuotes(s: string): string {
  let out = s;
  for (const [open, close] of QUOTE_PAIRS) {
    const o = count(out, open);
    const c = count(out, close);
    if (o > c && out.startsWith(open)) out = out.slice(open.length);
    else if (c > o) out = out.replace(new RegExp(`${close}([.!?。！？…,;:]*)$`), '$1');
  }
  if (count(out, '"') % 2 === 1) {
    if (out.startsWith('"')) out = out.slice(1);
    else out = out.replace(/"([.!?…,;:]*)$/, '$1');
  }
  return out;
}

// Capitalise the first LETTER (Almeida has verses that begin lowercase:
// "o Senhor pelejará…"). Letter = a character with distinct cases, so a
// leading quote or bracket is skipped and CJK is untouched.
function capitaliseFirstLetter(s: string): string {
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch.toLowerCase() !== ch.toUpperCase()) {
      return s.slice(0, i) + ch.toUpperCase() + s.slice(i + 1);
    }
  }
  return s;
}

/** §3.3 — card-only display cleanup (the reader keeps the raw text). */
export function cleanMoodText(raw: string): string {
  let s = raw;
  s = s.replace(/（(?:或译|或作)[^（）]*）/g, '');                      // 和合本 inline notes
  s = s.replace(/\s*[（(](?:细拉|細拉|Selá|Sela|Selah)[）)]/g, '');    // (Selah)
  s = s.replace(/\s+(?:Selah|Sela|Selá)\.?(?=\s|$)/g, '');            // bare Selah
  s = s.replace(/\s{2,}/g, ' ').trim();
  s = dropUnbalancedEdgeQuotes(s).trim();
  return capitaliseFirstLetter(s);
}

/** The verse's text for the card: each coordinate's corpus text (already
 *  lead-fixed) joined — with a space, or with nothing for the Chinese
 *  editions, whose punctuation carries its own spacing — then cleaned. */
export function joinVerseTexts(parts: readonly string[], editionId: string): string {
  return cleanMoodText(parts.join(editionId.startsWith('zh') ? '' : ' '));
}
