// The full-entry markup the lexicon build emits (scripts/build_lexicon.mjs):
// plain text with <b>…</b>, <i>…</i>, <ref r="john 13:35">Jo 13:35</ref> and
// newlines between senses. Parsed into flat runs the sheet renders as nested
// <Text>; a tap on a ref run opens the verse. Pure; tested.
export interface MarkupRun { text: string; b?: boolean; i?: boolean; ref?: string }

export function parseLexiconMarkup(src: string): MarkupRun[] {
  const runs: MarkupRun[] = [];
  let b = 0, i = 0;
  let ref: string | null = null;
  let pos = 0;
  const push = (text: string) => {
    if (!text) return;
    const run: MarkupRun = { text };
    if (b > 0) run.b = true;
    if (i > 0) run.i = true;
    if (ref) run.ref = ref;
    runs.push(run);
  };
  const re = /<(\/?)(b|i|ref)(?:\s+r="([^"]*)")?\s*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    push(src.slice(pos, m.index));
    pos = m.index + m[0].length;
    const closing = m[1] === '/';
    if (m[2] === 'b') b = Math.max(0, b + (closing ? -1 : 1));
    else if (m[2] === 'i') i = Math.max(0, i + (closing ? -1 : 1));
    else ref = closing ? null : (m[3] ?? null);
  }
  push(src.slice(pos));
  return runs;
}
