// Weekly devotionals: content pack (EN master + 6 translations) → one bundled
// JSON the Worker sends from. Verse text is NEVER taken from the pack: it is
// read from the corpus mirror per language by KJV coordinate, with the
// versification map applied (de/fr psalm titles, Joel…) — the content team's
// `ref_local_note` says the same and is cross-checked here. Plan cards come
// from data/plans.json (the app's own titles), the reference line from the
// pack's own `ref_display` (already in each language's convention).
//
//   npx --yes tsx workers/herbible-email/scripts/build_devotionals.ts \
//     --content <…/her-bible-email/content> --corpus <mirror with bibles/> \
//     --vmap <…/_work/topic-tags/versification-map.json>
//
// Output: workers/herbible-email/data/devotionals.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { makeLocalRef } from '../../../scripts/lib/local_ref.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, arr) => (a.startsWith('--') ? [a.slice(2), arr[i + 1]] : [])).filter(Boolean) as [string, string][]);
const CONTENT = resolve(args.content ?? '');
const CORPUS = resolve(args.corpus ?? '');
const VMAP = resolve(args.vmap ?? '');
const OUT = resolve(__dirname, '..', 'data', 'devotionals.json');
if (!existsSync(join(CONTENT, 'weekly-devotionals-01-20.json')) || !existsSync(join(CORPUS, 'bibles')) || !existsSync(VMAP)) {
  console.error('usage: --content <dir> --corpus <dir> --vmap <file>'); process.exit(1);
}

const LANGS = ['en', 'es', 'pt', 'fr', 'de', 'zh-Hans', 'zh-Hant'] as const;
type Lang = typeof LANGS[number];
const SLOT_KEYS = ['theme_title', 'theme_hook', 'theme_subhook', 'opening_quote', 'empathy_paragraph', 'scripture_transition',
  'reflection_paragraph', 'closing_line', 'greeting', 'author_note', 'invitation', 'sign_off'] as const;

interface PackItem {
  week: number; theme_zh: string; group: string; hero_prompt: string;
  scripture: { ref_display: string; ref_key: string; versification_risk: boolean; ref_local_note?: string };
  slots: Record<string, string>;
  plans: { slug: string; days: number; title: string }[];
}
interface Pack { locale: string; devotionals: PackItem[]; author?: { name: string; localised?: Record<string, string> } }

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const packs: Record<Lang, Pack> = {
  en: json(join(CONTENT, 'weekly-devotionals-01-20.json')),
  es: json(join(CONTENT, 'i18n', 'devotionals-es.json')),
  pt: json(join(CONTENT, 'i18n', 'devotionals-pt.json')),
  fr: json(join(CONTENT, 'i18n', 'devotionals-fr.json')),
  de: json(join(CONTENT, 'i18n', 'devotionals-de.json')),
  'zh-Hans': json(join(CONTENT, 'i18n', 'devotionals-zh-Hans.json')),
  'zh-Hant': json(join(CONTENT, 'i18n', 'devotionals-zh-Hant.json')),
};
const vmap = json(VMAP) as Record<string, Record<string, Record<string, string>>>;
const plans = json(resolve(__dirname, '..', 'data', 'plans.json')) as Record<string, Record<string, { title: string; days: number; minutes: number; cover: string }>>;

// "1 samuel 1:8" / "psalms 13:1-2" → corpus slug + verse list (KJV numbering).
const SLUG_FIX: Record<string, string> = { '1 samuel': 'i-samuel', '2 samuel': 'ii-samuel', '1 kings': 'i-kings', '2 kings': 'ii-kings',
  '1 chronicles': 'i-chronicles', '2 chronicles': 'ii-chronicles', '1 corinthians': 'i-corinthians', '2 corinthians': 'ii-corinthians',
  '1 thessalonians': 'i-thessalonians', '2 thessalonians': 'ii-thessalonians', '1 timothy': 'i-timothy', '2 timothy': 'ii-timothy',
  '1 peter': 'i-peter', '2 peter': 'ii-peter', '1 john': 'i-john', '2 john': 'ii-john', '3 john': 'iii-john',
  'song of solomon': 'song-of-solomon', 'revelation': 'revelation-of-john' };
function parseKey(key: string): { book: string; chapter: number; from: number; to: number } {
  const m = /^(.+?) (\d+):(\d+)(?:-(\d+))?$/.exec(key.trim().toLowerCase());
  if (!m) throw new Error(`bad ref_key ${key}`);
  const book = SLUG_FIX[m[1]] ?? m[1].replace(/\s+/g, '-');
  return { book, chapter: Number(m[2]), from: Number(m[3]), to: Number(m[4] ?? m[3]) };
}

const chapterCache = new Map<string, { verse: number; text: string }[] | null>();
function verseText(lang: string, book: string, chapter: number, verse: number): string | null {
  const k = `${lang}/${book}/${chapter}`;
  if (!chapterCache.has(k)) {
    const p = join(CORPUS, 'bibles', lang, 'books', book, 'chapters', `${chapter}.json`);
    chapterCache.set(k, existsSync(p) ? json(p).verses : null);
  }
  const vs = chapterCache.get(k);
  const hit = vs?.find(v => v.verse === verse);
  return hit ? String(hit.text).trim() : null;
}

const localRef = makeLocalRef({ vmap, corpusDir: CORPUS });

// KJV coordinate → this edition's coordinate + text (the whole passage joined).
function passage(lang: string, key: string): { text: string; local: string; kjv: string } {
  const r = parseKey(key);
  const parts: string[] = [];
  let firstLocal: string | null = null, lastLocal: string | null = null;
  for (let v = r.from; v <= r.to; v++) {
    const lr = localRef(lang, r.book, r.chapter, v);
    if (lr === 'MISSING') continue;
    const [c, vv] = lr.split(':').map(Number);
    const t = verseText(lang, r.book, c, vv);
    if (!t) throw new Error(`no text for ${lang} ${r.book} ${lr} (kjv ${key})`);
    parts.push(t);
    firstLocal ??= lr; lastLocal = lr;
  }
  if (!parts.length) throw new Error(`empty passage ${lang} ${key}`);
  const local = firstLocal === lastLocal ? `${r.book} ${firstLocal}` : `${r.book} ${firstLocal}-${(lastLocal as string).split(':')[1]}`;
  return { text: parts.join(' '), local, kjv: `${r.book} ${r.chapter}:${r.from}${r.to > r.from ? `-${r.to}` : ''}` };
}

// The pack's ref_display keeps its book name and separator ("Psalm 13,2-3"),
// but the numbers must be the corpus coordinates — what the reader sees when
// the CTA opens the app — not a print edition's convention (fr packs number
// psalm titles as verse 1; the Segond corpus does not).
function displayRef(display: string, local: string): string {
  const m = /^(.*?)\s*(\d+)\s*([:,])\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(display);
  if (!m) return display;
  const [c, vv] = (local.split(' ').pop() as string).split(':');
  const want = `${c}${m[3]}${vv}`;
  const have = `${m[2]}${m[3]}${m[4]}${m[5] ? `-${m[5]}` : ''}`;
  return have === want ? display : `${m[1]} ${want}`;
}

// "#9" → 9; anything else (the pack's "备选·…" alternates) → null = no hero yet.
const heroNumber = (s: string): number | null => { const m = /^#(\d{1,2})$/.exec(s.trim()); return m ? Number(m[1]) : null; };

// ── build ────────────────────────────────────────────────────────────────────
const weeks = packs.en.devotionals.map(d => d.week);
const issues = weeks.map(week => {
  const locales: Record<string, unknown> = {};
  const en = packs.en.devotionals.find(d => d.week === week)!;
  for (const lang of LANGS) {
    const item = packs[lang].devotionals.find(d => d.week === week);
    if (!item) throw new Error(`W${week} missing in ${lang}`);
    if (item.scripture.ref_key !== en.scripture.ref_key) throw new Error(`W${week} ${lang} ref_key differs from master`);
    for (const k of SLOT_KEYS) if (!item.slots[k]?.trim()) throw new Error(`W${week} ${lang} empty slot ${k}`);
    const p = passage(lang, item.scripture.ref_key);
    // The translators' own local coordinate, when they wrote one, must agree
    // with the map — a disagreement is a data bug, not a rendering choice.
    const note = item.scripture.ref_local_note ?? '';
    const localNums = p.local.split(' ').pop() as string;
    if (note && !note.replace(/,/g, ':').includes(localNums.replace(/-/, '-'))) {
      console.warn(`W${week} ${lang}: ref_local_note does not mention ${localNums} — check: ${note.slice(0, 80)}`);
    }
    const author = packs[lang].author?.localised?.[lang] ?? packs[lang].author?.name ?? packs.en.author?.name ?? 'Ana Costa';
    const planCards = item.plans.map(pl => {
      const info = plans[lang]?.[pl.slug] ?? plans.en?.[pl.slug];
      if (!info) throw new Error(`W${week} ${lang}: unknown plan slug ${pl.slug}`);
      return { slug: pl.slug, title: info.title, days: info.days, cover: info.cover };
    });
    if (new Set(planCards.map(c => c.slug)).size !== planCards.length) throw new Error(`W${week} duplicate plan`);
    const ref = displayRef(item.scripture.ref_display.trim(), p.local);
    if (ref !== item.scripture.ref_display.trim()) console.warn(`W${week} ${lang}: ref_display "${item.scripture.ref_display}" → "${ref}" (corpus numbering)`);
    locales[lang] = {
      ...Object.fromEntries(SLOT_KEYS.map(k => [k, item.slots[k].trim()])),
      verse_ref: ref,
      verse_text: p.text,
      verse_local: p.local,
      author_name: author,
      plans: planCards,
    };
  }
  return { id: `W${String(week).padStart(2, '0')}`, week, theme_zh: en.theme_zh, group: en.group, kjv: en.scripture.ref_key, hero: heroNumber(en.hero_prompt), locales };
});

writeFileSync(OUT, JSON.stringify({ v: 1, batch: '01-20', author: packs.en.author?.name ?? 'Ana Costa', issues }, null, 0) + '\n');
console.log(JSON.stringify({ issues: issues.length, langs: LANGS.length, bytes: readFileSync(OUT).length, heroes: issues.filter(i => i.hero).length, out: OUT }));
