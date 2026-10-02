import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOPICS_INDEX } from '../src/constants/topicsIndex';
import { EDITIONS, EDITION_IDS, editionById } from '../src/constants/editions';
import { CANONICAL_BOOK_SLUGS } from '../src/constants/bibleBookNames';
import { MOOD_VERSE_POOLS, MOOD_VERSE_LEAD, MOOD_VERSE_FALLBACK, MOOD_VERSE_SUBTITLE } from '../src/constants/moodVersesData';
import { applyLead, cleanMoodText, joinVerseTexts, parseCoord } from '../src/services/moodVerseText';
import {
  newDeck, loadDeck, drawMoodVerse, formatMoodRef, resolveCardText, warmMoodVerses, fallbackMoodCard, loadMoodVerseText,
} from '../src/services/moodVerses';
import { fetchChapter } from '../src/services/bibleService';
import type { Mood } from '../src/components/MoodEmoji';

jest.mock('../src/services/bibleService', () => ({ fetchChapter: jest.fn() }));

// The full suite runs 90+ files in parallel; a draw that has to wait on the
// worker's event loop must never trip the 4 s product budget and read as a
// fallback, so success-path draws get a generous budget here.
jest.setTimeout(60_000);
const SLOW = 60_000;
const MOODS = Object.keys(MOOD_VERSE_POOLS) as Mood[];
const LANGS = ['en', 'zh-Hans', 'zh-Hant', 'de', 'fr', 'es', 'pt'] as const;
const mockFetch = fetchChapter as jest.MockedFunction<typeof fetchChapter>;

// A synthetic corpus: every chapter has 180 verses (Psalm 119 is real) reading "<slug> <ch>:<v>".
// `failing` chapters reject like a dead network would.
function installCorpus(failing: Set<string> = new Set(), prefix: Record<string, string> = {}) {
  mockFetch.mockReset();
  mockFetch.mockImplementation(async (_code, _base, slug, chapter) => {
    if (failing.has('*') || failing.has(`${slug} ${chapter}`)) throw new Error('offline');
    return {
      verses: Array.from({ length: 180 }, (_, i) => ({
        verse: i + 1,
        text: `${prefix[`${slug} ${chapter}:${i + 1}`] ?? ''}${slug} ${chapter}:${i + 1}`,
      })),
    };
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  installCorpus();
});

describe('the pool (moodVersesData)', () => {
  test('nine moods, 100 unique cards each, first card is -001, ~20 core', () => {
    expect(MOODS).toHaveLength(9);
    const all = new Set<string>();
    for (const m of MOODS) {
      const vs = MOOD_VERSE_POOLS[m].verses;
      expect(vs).toHaveLength(100);
      expect(vs[0].id).toBe(`${m}-001`);
      const core = vs.filter(v => v.core).length;
      expect(core).toBeGreaterThanOrEqual(15);
      expect(core).toBeLessThanOrEqual(30);
      for (const v of vs) { expect(all.has(v.id)).toBe(false); all.add(v.id); }
    }
    expect(all.size).toBe(900);
  });

  test('every card is 1–3 consecutive verses of one canonical book, per edition too', () => {
    const slugs = new Set(CANONICAL_BOOK_SLUGS);
    const run = (refs: readonly string[]) => {
      expect(refs.length).toBeGreaterThanOrEqual(1);
      expect(refs.length).toBeLessThanOrEqual(3);
      const cs = refs.map(r => parseCoord(r)!);
      for (const c of cs) { expect(c).toBeTruthy(); expect(slugs.has(c.slug)).toBe(true); }
      for (let i = 1; i < cs.length; i += 1) {
        expect(cs[i].slug).toBe(cs[0].slug);
        expect(cs[i].chapter).toBe(cs[0].chapter);
        expect(cs[i].verse).toBe(cs[i - 1].verse + 1);
      }
    };
    for (const m of MOODS) for (const v of MOOD_VERSE_POOLS[m].verses) {
      run(v.refs);
      for (const [ed, refs] of Object.entries(v.local ?? {})) {
        expect(EDITION_IDS).toContain(ed);
        run(refs!);
        expect(refs!.length).toBe(v.refs.length);
      }
    }
  });

  test('every topic — per card and per mood — is in the Topics index', () => {
    const ids = new Set(TOPICS_INDEX.map(t => t.id));
    for (const m of MOODS) {
      for (const t of MOOD_VERSE_POOLS[m].topics) expect(ids.has(t)).toBe(true);
      for (const v of MOOD_VERSE_POOLS[m].verses) expect(ids.has(v.topic)).toBe(true);
    }
  });

  test('titles and the subtitle exist in all seven languages', () => {
    for (const l of LANGS) {
      expect(MOOD_VERSE_SUBTITLE[l]).toBeTruthy();
      for (const m of MOODS) expect(MOOD_VERSE_POOLS[m].title[l]).toBeTruthy();
    }
  });

  test('the offline fallback covers every mood in every edition and opens with no title', () => {
    for (const m of MOODS) for (const ed of EDITION_IDS) {
      const text = MOOD_VERSE_FALLBACK[m][ed];
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toMatch(/^(?:（|Ein Psalm|Psaume|Salmo|[A-ZÁÉÍÓÚÑ]{3,} )/u);
    }
  });

  test('lead fixes are keyed by edition and point at coordinates the pool uses', () => {
    const used = new Set<string>();
    for (const m of MOODS) for (const v of MOOD_VERSE_POOLS[m].verses) {
      for (const ed of EDITION_IDS) for (const r of (v.local?.[ed] ?? v.refs)) used.add(`${ed} ${r}`);
    }
    for (const [ed, table] of Object.entries(MOOD_VERSE_LEAD)) {
      expect(EDITION_IDS).toContain(ed);
      for (const r of Object.keys(table!)) expect(used.has(`${ed} ${r}`)).toBe(true);
    }
  });
});

describe('card text rules (moodVerseText)', () => {
  test('applyLead drops a Psalm title only when the text really starts with it', () => {
    expect(applyLead('Ein Psalm Davids. Der HERR ist mein Hirte', ['Ein Psalm Davids. ', ''])).toBe('Der HERR ist mein Hirte');
    expect(applyLead('Salmo de David. JEHOVÁ es mi pastor', ['Salmo de David. JEHOVÁ', 'Jehová'])).toBe('Jehová es mi pastor');
    expect(applyLead('Der HERR ist mein Hirte', ['Ein Psalm Davids. ', ''])).toBe('Der HERR ist mein Hirte');
    expect(applyLead('x', undefined)).toBe('x');
  });

  test('cleanMoodText removes Selah, 和合本 notes and lone edge quotes, and capitalises', () => {
    expect(cleanMoodText('你们要休息，要知道我是神（或译：上帝）！（细拉）')).toBe('你们要休息，要知道我是神！');
    expect(cleanMoodText('Be still, and know that I am God. Selah')).toBe('Be still, and know that I am God.');
    expect(cleanMoodText('Selah. He restores my soul.')).toBe('Selah. He restores my soul.');   // only a trailing/bare marker goes
    expect(cleanMoodText('o Senhor pelejará por vós')).toBe('O Senhor pelejará por vós');
    expect(cleanMoodText('“Be still, and know that I am God.')).toBe('Be still, and know that I am God.');
    expect(cleanMoodText('and know that I am God.”')).toBe('And know that I am God.');
    expect(cleanMoodText('“Be still,” he said.')).toBe('“Be still,” he said.');
    expect(cleanMoodText('…不要作声。」')).toBe('…不要作声。');
  });

  test('joinVerseTexts spaces Latin editions and butts Chinese ones', () => {
    expect(joinVerseTexts(['a.', 'b.'], 'en-bsb')).toBe('A. b.');
    expect(joinVerseTexts(['甲。', '乙。'], 'zh-Hans')).toBe('甲。乙。');
  });
});

describe('formatMoodRef', () => {
  test('follows the edition language and numbering', () => {
    expect(formatMoodRef(editionById('en'), ['philippians 4:6', 'philippians 4:7'])).toBe('Philippians 4:6-7');
    expect(formatMoodRef(editionById('zh-Hans'), ['psalms 46:10'])).toBe('诗篇 46:10');
    expect(formatMoodRef(editionById('de'), ['psalms 46:11'])).toMatch(/46:11$/);
    expect(formatMoodRef(editionById('en-bsb'), ['revelation-of-john 21:4'])).toBe('Revelation 21:4');
  });
});

describe('decks', () => {
  test('the first deck leads with the core verses and never repeats inside itself', () => {
    const d = newDeck('anxious', 0, null);
    expect(new Set(d.order).size).toBe(100);
    const core = new Set(MOOD_VERSE_POOLS.anxious.verses.filter(v => v.core).map(v => v.id));
    for (let i = 0; i < core.size; i += 1) expect(core.has(d.order[i])).toBe(true);
    expect(d.pos).toBe(0);
    expect(d.gen).toBe(0);
  });

  test('a later deck is a full shuffle whose first card differs from the last one seen', () => {
    for (let n = 0; n < 50; n += 1) {
      const last = MOOD_VERSE_POOLS.sad.verses[n % 100].id;
      const d = newDeck('sad', 1, last);
      expect(new Set(d.order).size).toBe(100);
      expect(d.order[0]).not.toBe(last);
    }
  });

  test('a stored deck with ids the pool no longer has is re-dealt at its generation', async () => {
    await AsyncStorage.setItem('moodDeck:v1:calm', JSON.stringify({ order: ['calm-001', 'gone-999'], pos: 1, lastId: 'calm-001', gen: 3 }));
    const d = await loadDeck('calm');
    expect(d.order).toHaveLength(100);
    expect(d.gen).toBe(3);
    expect(d.pos).toBe(0);
    expect(d.order[0]).not.toBe('calm-001');
  });

  test('a deck with a duplicated id is rejected and re-dealt', async () => {
    const d0 = newDeck('calm', 0, null);
    const dup = { ...d0, order: [d0.order[0], ...d0.order.slice(0, 99)], gen: 2 };
    await AsyncStorage.setItem('moodDeck:v1:calm', JSON.stringify(dup));
    const d = await loadDeck('calm');
    expect(new Set(d.order).size).toBe(100);
    expect(d.gen).toBe(0);
  });

  test('garbage in storage yields a fresh first deck', async () => {
    await AsyncStorage.setItem('moodDeck:v1:calm', '{not json');
    const d = await loadDeck('calm');
    expect(d.order).toHaveLength(100);
    expect(d.gen).toBe(0);
  });
});

describe('drawMoodVerse', () => {
  const en = editionById('en');

  test('100 draws show 100 different cards; the 101st opens a new deck that does not repeat the 100th', async () => {
    const seen: string[] = [];
    for (let i = 0; i < 100; i += 1) {
      const c = await drawMoodVerse('happy', en, SLOW);
      expect(c.fallback).toBe(false);
      expect(c.deckPos).toBe(i);
      expect(c.deckGen).toBe(0);
      if (i === 0) expect(c.entry.core).toBe(true);   // a fresh install meets a core verse first
      seen.push(c.entry.id);
    }
    expect(new Set(seen).size).toBe(100);
    const next = await drawMoodVerse('happy', en, SLOW);
    expect(next.deckGen).toBe(1);
    expect(next.deckPos).toBe(0);
    expect(next.entry.id).not.toBe(seen[99]);
  });

  test('the text is the corpus text of the card, reference localised', async () => {
    const c = await drawMoodVerse('anxious', en, SLOW);
    const first = parseCoord(c.refs[0])!;
    expect(c.text.startsWith(`${first.slug.charAt(0).toUpperCase()}${first.slug.slice(1)} ${first.chapter}:${first.verse}`)).toBe(true);
    expect(c.ref).toMatch(new RegExp(`${first.chapter}:${first.verse}`));
  });

  test('a card whose chapter will not load is skipped and comes back in the next deal', async () => {
    const deck = newDeck('weak', 0, null);
    await AsyncStorage.setItem('moodDeck:v1:weak', JSON.stringify(deck));
    const bad = MOOD_VERSE_POOLS.weak.verses.find(v => v.id === deck.order[0])!;
    const c0 = parseCoord(bad.refs[0])!;
    installCorpus(new Set([`${c0.slug} ${c0.chapter}`]));
    const c = await drawMoodVerse('weak', en, SLOW);
    expect(c.fallback).toBe(false);
    expect(c.entry.id).toBe(deck.order[1]);
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:weak'))!);
    expect(stored.pos).toBe(2);
    expect(stored.lastId).toBe(deck.order[1]);
  });

  test('offline: the bundled -001 verse shows and the deck does not move', async () => {
    installCorpus(new Set(['*']));
    const deck = newDeck('fearful', 0, null);
    await AsyncStorage.setItem('moodDeck:v1:fearful', JSON.stringify(deck));
    const c = await drawMoodVerse('fearful', editionById('zh-Hans'), 500);
    expect(c.fallback).toBe(true);
    expect(c.entry.id).toBe('fearful-001');
    expect(c.text).toBe(MOOD_VERSE_FALLBACK.fearful['zh-Hans']);
    expect(c.deckPos).toBe(-1);
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:fearful'))!);
    expect(stored.pos).toBe(0);
    // The one write allowed: a -001 next in line goes to the back, so the first
    // real card is not the verse she just saw offline.
    expect(stored.order[0]).not.toBe('fearful-001');
    expect(new Set(stored.order).size).toBe(100);
    expect(fallbackMoodCard('fearful', editionById('pt')).text).toBe(MOOD_VERSE_FALLBACK.fearful.pt);
  });

  test('offline with cached chapters: the draw walks the deck and finds a real card', async () => {
    // Laid by hand, not dealt: `newDeck` shuffles with Math.random, and the
    // sad core cards hold two chapter pairs (sad-023/-067 Romans 8, sad-035/
    // -066 John 14), so ~1 deal in 27 put a mate ahead of the 5th card and
    // "only that chapter loads" let the mate load first — the draw, rightly,
    // stopped there. This 5th card is the only one of its chapter in the pool.
    const pool = MOOD_VERSE_POOLS.sad.verses;
    const chapterOf = (v: (typeof pool)[number]) => { const c = parseCoord(v.refs[0])!; return `${c.slug} ${c.chapter}`; };
    const fifth = pool.find(v => pool.every(o => o === v || chapterOf(o) !== chapterOf(v)))!;
    const others = pool.filter(v => v !== fifth).map(v => v.id);
    const order = [...others.slice(0, 4), fifth.id, ...others.slice(4)];
    await AsyncStorage.setItem('moodDeck:v1:sad', JSON.stringify({ order, pos: 0, lastId: null, gen: 0 }));
    const c5 = parseCoord(fifth.refs[0])!;
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (_c, _b, slug, chapter) => {
      if (slug !== c5.slug || chapter !== c5.chapter) throw new Error('offline');
      return { verses: Array.from({ length: 180 }, (_, i) => ({ verse: i + 1, text: `${slug} ${chapter}:${i + 1}` })) };
    });
    const c = await drawMoodVerse('sad', en, SLOW);
    expect(c.fallback).toBe(false);
    expect(c.entry.id).toBe(fifth.id);
    expect(c.deckPos).toBe(4);
  });

  test('a card the sheet no longer wants is not burned', async () => {
    const deck = newDeck('calm', 0, null);
    await AsyncStorage.setItem('moodDeck:v1:calm', JSON.stringify(deck));
    const c = await drawMoodVerse('calm', en, SLOW, () => false);
    expect(c.fallback).toBe(false);
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:calm'))!);
    expect(stored.pos).toBe(0);
    expect(stored.lastId).toBeNull();
  });

  test('a draw and the warm-up racing on the same mood leave the deck advanced', async () => {
    const [c] = await Promise.all([drawMoodVerse('blessed', en, SLOW), warmMoodVerses(en)]);
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:blessed'))!);
    expect(stored.pos).toBe(1);
    expect(stored.lastId).toBe(c.entry.id);
  });

  test('loadMoodVerseText brings a shown verse back for the day sheet', async () => {
    const entry = MOOD_VERSE_POOLS.anxious.verses[3];
    const text = await loadMoodVerseText('anxious', { id: entry.id, edition: 'en-bsb' });
    expect(text).toContain(parseCoord(entry.refs[0])!.chapter + ':');
    installCorpus(new Set(['*']));
    expect(await loadMoodVerseText('anxious', { id: 'anxious-001', edition: 'de' })).toBe(MOOD_VERSE_FALLBACK.anxious.de);
    expect(await loadMoodVerseText('anxious', { id: entry.id, edition: 'de' })).toBeNull();
    expect(await loadMoodVerseText('anxious', { id: 'nope-1', edition: 'en' })).toBeNull();
    expect(await loadMoodVerseText('anxious', { id: entry.id, edition: 'xx' })).toBeNull();
  });

  test('a dead chapter at the end of the deck re-deals instead of pinning the mood to the fallback', async () => {
    const deck = { ...newDeck('calm', 0, null), pos: 99 };
    await AsyncStorage.setItem('moodDeck:v1:calm', JSON.stringify(deck));
    const last = MOOD_VERSE_POOLS.calm.verses.find(v => v.id === deck.order[99])!;
    const c0 = parseCoord(last.refs[0])!;
    installCorpus(new Set([`${c0.slug} ${c0.chapter}`]));
    const c = await drawMoodVerse('calm', en, SLOW);
    expect(c.fallback).toBe(false);
    expect(c.deckGen).toBe(1);
    expect(c.deckPos).toBe(0);
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:calm'))!);
    expect(stored.gen).toBe(1);
    expect(stored.pos).toBe(1);
  });

  test('a hung storage read still yields a card', async () => {
    const spy = jest.spyOn(AsyncStorage, 'getItem').mockImplementation(() => new Promise(() => {}));
    try {
      const c = await drawMoodVerse('blessed', en, 200);
      expect(c.fallback).toBe(true);
      expect(c.entry.id).toBe('blessed-001');
    } finally { spy.mockRestore(); }
  });

  test('the lead fix is applied to the edition-local coordinate', async () => {
    const de = editionById('de');
    const [ref, fix] = Object.entries(MOOD_VERSE_LEAD.de!)[0];
    installCorpus(new Set(), { [ref]: fix[0] });
    const entry = MOODS.flatMap(m => MOOD_VERSE_POOLS[m].verses).find(v => (v.local?.de ?? v.refs).includes(ref))!;
    const text = await resolveCardText(entry, de);
    expect(text.startsWith(fix[0])).toBe(false);
    expect(text).toContain(ref.replace(/^([a-z])/, (ch) => ch.toUpperCase()).split(' ')[0]);
  });
});

describe('warmMoodVerses', () => {
  test('reads one chapter per mood, writes a deck only when it dealt one, and gives up after three straight failures', async () => {
    await warmMoodVerses(editionById('en'));
    expect(mockFetch.mock.calls.length).toBeLessThanOrEqual(9);
    expect(mockFetch.mock.calls.length).toBeGreaterThan(0);
    for (const m of MOODS) expect(await AsyncStorage.getItem(`moodDeck:v1:${m}`)).not.toBeNull();
    // Second launch: the stored decks are read, not rewritten.
    const setSpy = jest.spyOn(AsyncStorage, 'setItem');
    await warmMoodVerses(editionById('en'));
    expect(setSpy.mock.calls.filter(([k]) => String(k).startsWith('moodDeck:')).length).toBe(0);
    setSpy.mockRestore();

    installCorpus(new Set(['*']));
    await warmMoodVerses(editionById('en'));
    expect(mockFetch.mock.calls.length).toBe(3);
  });

  test('a spent deck is re-dealt and written down so the warmed cards are the ones drawn', async () => {
    const spent = { ...newDeck('happy', 0, null), pos: 100, lastId: MOOD_VERSE_POOLS.happy.verses[5].id };
    await AsyncStorage.setItem('moodDeck:v1:happy', JSON.stringify(spent));
    await warmMoodVerses(editionById('en'));
    const stored = JSON.parse((await AsyncStorage.getItem('moodDeck:v1:happy'))!);
    expect(stored.gen).toBe(1);
    expect(stored.pos).toBe(0);
    expect(stored.order[0]).not.toBe(spent.lastId);
    const c = await drawMoodVerse('happy', editionById('en'), SLOW);
    expect(c.entry.id).toBe(stored.order[0]);
  });

  test('every edition in the table is one the app ships', () => {
    expect(EDITIONS.map(e => e.id).sort()).toEqual([...EDITION_IDS].sort());
  });
});
