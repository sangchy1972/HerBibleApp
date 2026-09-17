// CrossWire KJV OSIS (kjv.osis.xml, module 3.1) → per-verse tagged segments.
//
// A verse body looks like
//   <w lemma="strong:H07225">In the beginning</w> <w lemma="strong:H0430">God</w>
//   <w morph="strongMorph:TH8804" lemma="strong:H0853 strong:H01254">created</w> …
//   <transChange type="added">hath</transChange>  <divineName>Lord</divineName>
//   <note type="study" …>…</note>  <q who="Jesus" marker="">…</q>
// NT words carry `lemma="strong:G3588 strong:G3056 lemma.TR:ο lemma.TR:λογος"`
// and `morph="robinson:T-NSM robinson:N-NSM"` (one code per Strong number).
//
// Output per verse: an array of segments — plain strings (space/punctuation
// between words) and tagged tuples [text, "H7225 H853", "TH8804" | ""]. The
// concatenation of all segment texts is the verse text; the build compares it
// with the app's own KJV chapter text (same CrossWire lineage) and refuses a
// verse that does not match rather than mis-attach a tag.
import { readFileSync } from 'node:fs';

/** OSIS book ids → the app's corpus slugs (constants/bibleBookNames order). */
export const OSIS_TO_SLUG = {
  Gen: 'genesis', Exod: 'exodus', Lev: 'leviticus', Num: 'numbers', Deut: 'deuteronomy', Josh: 'joshua', Judg: 'judges',
  Ruth: 'ruth', '1Sam': 'i-samuel', '2Sam': 'ii-samuel', '1Kgs': 'i-kings', '2Kgs': 'ii-kings', '1Chr': 'i-chronicles',
  '2Chr': 'ii-chronicles', Ezra: 'ezra', Neh: 'nehemiah', Esth: 'esther', Job: 'job', Ps: 'psalms', Prov: 'proverbs',
  Eccl: 'ecclesiastes', Song: 'song-of-solomon', Isa: 'isaiah', Jer: 'jeremiah', Lam: 'lamentations', Ezek: 'ezekiel',
  Dan: 'daniel', Hos: 'hosea', Joel: 'joel', Amos: 'amos', Obad: 'obadiah', Jonah: 'jonah', Mic: 'micah', Nah: 'nahum',
  Hab: 'habakkuk', Zeph: 'zephaniah', Hag: 'haggai', Zech: 'zechariah', Mal: 'malachi',
  Matt: 'matthew', Mark: 'mark', Luke: 'luke', John: 'john', Acts: 'acts', Rom: 'romans', '1Cor': 'i-corinthians',
  '2Cor': 'ii-corinthians', Gal: 'galatians', Eph: 'ephesians', Phil: 'philippians', Col: 'colossians',
  '1Thess': 'i-thessalonians', '2Thess': 'ii-thessalonians', '1Tim': 'i-timothy', '2Tim': 'ii-timothy', Titus: 'titus',
  Phlm: 'philemon', Heb: 'hebrews', Jas: 'james', '1Pet': 'i-peter', '2Pet': 'ii-peter', '1John': 'i-john',
  '2John': 'ii-john', '3John': 'iii-john', Jude: 'jude', Rev: 'revelation-of-john',
};

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };
export function decodeEntities(s) {
  return s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, m => ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** "strong:H07225 strong:H0853 lemma.TR:εν" → ["H7225", "H853"] (leading zeros dropped). */
export function strongIds(lemmaAttr) {
  const out = [];
  for (const m of lemmaAttr.matchAll(/strong:([HG])0*(\d+)/g)) out.push(m[1] + m[2]);
  return out;
}
/** "strongMorph:TH8804" → ["TH8804"]; "robinson:T-NSM robinson:N-NSM" → ["T-NSM", "N-NSM"]. */
export function morphCodes(morphAttr) {
  const out = [];
  for (const m of morphAttr.matchAll(/(?:strongMorph|robinson):([A-Za-z0-9-]+)/g)) out.push(m[1]);
  return out;
}

const stripTags = (s) => s.replace(/<[^>]+>/g, '');

/**
 * Tokenize one verse body into segments. Notes (study/footnote/variant) are
 * dropped whole; every other element is unwrapped. Whitespace is collapsed to
 * single spaces and trimmed at the ends, matching the corpus text.
 */
export function tokenizeVerse(body) {
  const segs = [];
  let i = 0;
  const push = (text) => {
    if (!text) return;
    const last = segs[segs.length - 1];
    if (typeof last === 'string') segs[segs.length - 1] = last + text; else segs.push(text);
  };
  while (i < body.length) {
    const lt = body.indexOf('<', i);
    if (lt < 0) { push(decodeEntities(body.slice(i))); break; }
    push(decodeEntities(body.slice(i, lt)));
    const gt = body.indexOf('>', lt);
    const tag = body.slice(lt + 1, gt);
    i = gt + 1;
    if (tag.startsWith('note')) {                       // <note …>…</note> — dropped
      const end = body.indexOf('</note>', i);
      i = end < 0 ? body.length : end + 7;
      continue;
    }
    if (tag.startsWith('w ') || tag === 'w') {           // <w …>text</w>
      const end = body.indexOf('</w>', i);
      const inner = end < 0 ? '' : body.slice(i, end);
      i = end < 0 ? body.length : end + 4;
      const lemma = /lemma="([^"]*)"/.exec(tag)?.[1] ?? '';
      const morph = /morph="([^"]*)"/.exec(tag)?.[1] ?? '';
      const text = decodeEntities(stripTags(inner));
      const ids = strongIds(lemma);
      if (!text) continue;
      if (ids.length === 0) { push(text); continue; }
      segs.push([text, ids.join(' '), morphCodes(morph).join(' ')]);
      continue;
    }
    // every other tag (transChange, divineName, q, seg, milestone, lb, foreign, hi, …) is unwrapped
  }
  // Collapse whitespace across the whole verse while keeping segment boundaries.
  const out = [];
  let prevEndsSpace = true;   // leading whitespace is trimmed
  for (const s of segs) {
    if (typeof s === 'string') {
      let t = s.replace(/\s+/g, ' ');
      if (prevEndsSpace) t = t.replace(/^ /, '');
      if (!t) continue;
      out.push(t);
      prevEndsSpace = t.endsWith(' ');
    } else {
      let t = s[0].replace(/\s+/g, ' ');
      if (prevEndsSpace) t = t.replace(/^ /, '');
      if (!t) continue;
      out.push([t, s[1], s[2]]);
      prevEndsSpace = t.endsWith(' ');
    }
  }
  // trailing whitespace
  const last = out[out.length - 1];
  if (typeof last === 'string') { const t = last.replace(/ $/, ''); if (t) out[out.length - 1] = t; else out.pop(); }
  else if (last) { const t = last[0].replace(/ $/, ''); out[out.length - 1] = [t, last[1], last[2]]; }
  return out;
}

export const segmentsText = (segs) => segs.map(s => (typeof s === 'string' ? s : s[0])).join('');

/** Iterate every verse of the OSIS file: { osisId, book, chapter, verse, segs }. */
export function* iterateVerses(osisPath) {
  const xml = readFileSync(osisPath, 'utf8');
  const re = /<verse osisID="([^"]+)" sID="[^"]*"\/>([\s\S]*?)<verse eID="\1"\/>/g;
  let m;
  while ((m = re.exec(xml))) {
    const [book, c, v] = m[1].split('.');
    yield { osisId: m[1], book, chapter: Number(c), verse: Number(v), segs: tokenizeVerse(m[2]) };
  }
}
