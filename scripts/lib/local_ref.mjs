// KJV coordinate → the coordinate the same verse occupies in another edition of
// the corpus. Shared by build_topics.mjs and the email devotional build so both
// quote the verse the app itself shows.
//
// The topic-tags versification map is SPARSE: it only lists verses whose
// alignment the aligner confirmed, so a shifted chapter can have holes
// (de Psalm 13 maps 13:1, 13:5, 13:6 and nothing between). Falling back to
// identity inside such a hole quotes the wrong verse; this resolver fills the
// holes instead:
//   1. a map entry wins ('c:v' or 'MISSING');
//   2. de/fr Psalms shift by the chapter's verse-count delta — the exact rule
//      src/constants/versification.ts applies in the reader (map entries agree
//      with it 100%, checked 2026-09-05);
//   3. a hole between two mapped neighbours that agree on the shift takes it;
//   4. after the last mapped verse the shift persists to the chapter's end;
//   5. before the first mapped verse it applies only when the previous chapter
//      absorbed/released exactly those verses (a chapter-boundary move, not a
//      merge further down);
//   6. neighbours that disagree → 'MISSING' (never guess a verse's text).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function makeLocalRef({ vmap, corpusDir }) {
  const lens = new Map();
  const chapterLen = (lang, book, ch) => {
    const k = `${lang}/${book}/${ch}`;
    if (!lens.has(k)) {
      const p = join(corpusDir, 'bibles', lang, 'books', book, 'chapters', `${ch}.json`);
      lens.set(k, existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).verses.length : null);
    }
    return lens.get(k);
  };
  const delta = (lang, book, ch) => {
    const en = chapterLen('en', book, ch), loc = chapterLen(lang, book, ch);
    return en == null || loc == null ? null : loc - en;
  };
  const parse = s => s.split(':').map(Number);

  return function localRef(lang, book, chapter, verse) {
    const entries = vmap[lang]?.[book];
    const direct = entries?.[`${chapter}:${verse}`];
    if (direct) return direct;

    if ((lang === 'de' || lang === 'fr') && book === 'psalms') {
      const d = delta(lang, book, chapter) ?? 0;
      return `${chapter}:${verse + (d > 0 && d <= 2 ? d : 0)}`;
    }
    if (!entries) return `${chapter}:${verse}`;

    let left = null, right = null;
    for (const [k, v] of Object.entries(entries)) {
      if (v === 'MISSING') continue;
      const [c, vv] = parse(k);
      if (c !== chapter) continue;
      const [lc, lv] = parse(v);
      const off = { v: vv, dc: lc - c, dv: lv - vv };
      if (vv < verse && (!left || vv > left.v)) left = off;
      if (vv > verse && (!right || vv < right.v)) right = off;
    }
    const same = (a, b) => a.dc === b.dc && a.dv === b.dv;
    let off = null;
    if (left && right) { if (same(left, right)) off = left; else return 'MISSING'; }
    else if (left) off = left;
    else if (right && right.dc === 0 && delta(lang, book, chapter - 1) === -right.dv) off = right;
    if (!off || (off.dc === 0 && off.dv === 0)) return `${chapter}:${verse}`;

    let lc = chapter + off.dc, lv = verse + off.dv;
    if (lv < 1) {
      const prevLen = chapterLen(lang, book, lc - 1);
      if (prevLen == null || prevLen + lv < 1) return 'MISSING';
      return `${lc - 1}:${prevLen + lv}`;
    }
    const len = chapterLen(lang, book, lc);
    if (len == null) return 'MISSING';
    if (lv > len) {
      const nextLen = chapterLen(lang, book, lc + 1);
      if (nextLen == null || lv - len > nextLen) return 'MISSING';
      lc += 1; lv -= len;
    }
    return `${lc}:${lv}`;
  };
}
