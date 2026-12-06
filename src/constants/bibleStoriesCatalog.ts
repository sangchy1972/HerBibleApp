import type { LanguageCode } from '../state/TranslationsContext';

export type StoryBgmTrackId =
  | 'story-harp-orlando'
  | 'story-guitar-lullaby'
  | 'story-cello-prelude'
  | 'story-flute-morning'
  | 'story-piano-gnossienne'
  | 'story-piano-moonlight';

export const BIBLE_STORIES_CDN_BASE = 'https://covers.everlandapps.com/bible-stories/v1';

export type BibleStorySeriesId = 'women-of-grace' | 'timeless-encounters';

export interface BibleStoryMeta {
  id: string;
  episodeNumber: number;
  seriesId: BibleStorySeriesId;
  durationMin: number;
  bgmTrackId: StoryBgmTrackId;
  bookCode: string;
  bookSlug: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  moods: readonly string[];
  /** Warm editorial fallback color behind cover photography. */
  accentBg: string;
  title: Record<LanguageCode, string>;
}

export interface BibleStoryAct {
  actNumber: 1 | 2 | 3;
  label: string;
  heading: string;
  paragraphs: string[];
}

export interface BibleStoryEpisode {
  schema: 'bible-story-v1';
  id: string;
  episodeNumber: number;
  seriesId: BibleStorySeriesId;
  seriesTitle: string;
  title: string;
  subtitle: string;
  durationMin: number;
  bgmTrackId: StoryBgmTrackId;
  bookCode: string;
  bookSlug: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
  verseRefDisplay: string;
  moods: string[];
  acts: BibleStoryAct[];
  keyVerse: {
    display: string;
    translation: string;
    text: string;
  };
  prayer: {
    heading: string;
    body: string;
  };
}

export const BIBLE_STORY_SERIES_TITLE: Record<BibleStorySeriesId, Record<LanguageCode, string>> = {
  'women-of-grace': {
    en: 'Women of Grace',
    'zh-Hans': '圣经里的她们',
    'zh-Hant': '聖經裡的她們',
    es: 'Mujeres de Gracia',
    pt: 'Mulheres de Graça',
    de: 'Frauen der Gnade',
    fr: 'Femmes de Grâce',
  },
  'timeless-encounters': {
    en: 'Timeless Encounters',
    'zh-Hans': '温柔的相遇',
    'zh-Hant': '溫柔的相遇',
    es: 'Encuentros de Paz',
    pt: 'Encontros de Paz',
    de: 'Stille Begegnungen',
    fr: 'Rencontres de Paix',
  },
};

const T = (
  en: string, zhHans: string, zhHant: string, es: string, pt: string, de: string, fr: string,
): Record<LanguageCode, string> => ({ en, 'zh-Hans': zhHans, 'zh-Hant': zhHant, es, pt, de, fr });

export const BIBLE_STORIES_CATALOG: readonly BibleStoryMeta[] = [
  // ── Series A: Women of Grace (8) ─────────────────────────────────────────
  {
    id: 'ep01-hagar',
    episodeNumber: 1,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-harp-orlando',
    bookCode: 'GEN',
    bookSlug: 'genesis',
    chapter: 16,
    verseStart: 13,
    verseEnd: 13,
    moods: ['lonely', 'sad', 'unseen'],
    accentBg: '#3D352E',
    title: T(
      'The God Who Sees Every Tear',
      '他能看到你所有的眼泪',
      '祂能看見你所有的眼淚',
      'El Dios que ve cada lágrima',
      'O Deus que vê cada lágrima',
      'Der Gott, der jede Träne sieht',
      'Le Dieu qui voit chaque larme',
    ),
  },
  {
    id: 'ep02-ruth',
    episodeNumber: 2,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-guitar-lullaby',
    bookCode: 'RUT',
    bookSlug: 'ruth',
    chapter: 1,
    verseStart: 16,
    verseEnd: 16,
    moods: ['grief', 'lonely', 'loyal'],
    accentBg: '#4A3C2A',
    title: T(
      'Where You Go, I Will Go',
      '你往哪里去，我也往哪里去',
      '你往哪裡去，我也往哪裡去',
      'A donde tú vayas, iré yo',
      'Aonde quer que fores, irei eu',
      'Wo du hingehst, da will ich auch hingehen',
      'Où tu iras, j\'irai',
    ),
  },
  {
    id: 'ep03-hannah',
    episodeNumber: 3,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-cello-prelude',
    bookCode: '1SA',
    bookSlug: 'i-samuel',
    chapter: 1,
    verseStart: 15,
    verseEnd: 17,
    moods: ['waiting', 'sad', 'anxious'],
    accentBg: '#463834',
    title: T(
      'When Words Run Dry',
      '说不出话的时候，眼泪也是祷告',
      '說不出話的時候，眼淚也是禱告',
      'Cuando se acaban las palabras',
      'Quando faltam as palavras',
      'Wenn die Worte fehlen',
      'Quand les mots manquent',
    ),
  },
  {
    id: 'ep04-esther',
    episodeNumber: 4,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-piano-gnossienne',
    bookCode: 'EST',
    bookSlug: 'esther',
    chapter: 4,
    verseStart: 14,
    verseEnd: 14,
    moods: ['fear', 'courage', 'overwhelmed'],
    accentBg: '#4E372D',
    title: T(
      'For Such a Time as This',
      '也许就是为了这一刻',
      '也許就是為了這一刻',
      'Para un momento como este',
      'Para um tempo como este',
      'Für genau diese Zeit',
      'Pour un temps comme celui-ci',
    ),
  },
  {
    id: 'ep05-mary-annunciation',
    episodeNumber: 5,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-flute-morning',
    bookCode: 'LUK',
    bookSlug: 'luke',
    chapter: 1,
    verseStart: 38,
    verseEnd: 38,
    moods: ['uncertain', 'peace', 'hope'],
    accentBg: '#3A3A44',
    title: T(
      'A Quiet, Brave Yes',
      '一个温柔却勇敢的答应',
      '一個溫柔卻勇敢的答應',
      'Un sí sereno y valiente',
      'Um sim sereno e corajoso',
      'Ein stilles, mutiges Ja',
      'Un oui calme et courageux',
    ),
  },
  {
    id: 'ep06-woman-at-well',
    episodeNumber: 6,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-harp-orlando',
    bookCode: 'JHN',
    bookSlug: 'john',
    chapter: 4,
    verseStart: 14,
    verseEnd: 14,
    moods: ['shame', 'lonely', 'healing'],
    accentBg: '#4A3F32',
    title: T(
      'Noon by the Well',
      '正午井旁的相遇',
      '正午井旁的相遇',
      'Al mediodía junto al pozo',
      'Ao meio-dia junto ao poço',
      'Mittags am Brunnen',
      'À midi près du puits',
    ),
  },
  {
    id: 'ep07-bleeding-woman',
    episodeNumber: 7,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-cello-prelude',
    bookCode: 'MRK',
    bookSlug: 'mark',
    chapter: 5,
    verseStart: 34,
    verseEnd: 34,
    moods: ['weary', 'hope', 'healing'],
    accentBg: '#46333A',
    title: T(
      'Just the Edge of His Cloak',
      '轻轻碰一下衣角',
      '輕輕碰一下衣角',
      'Solo el borde de su manto',
      'Apenas a borda do manto',
      'Nur der Saum seines Gewandes',
      'Juste le bord de son vêtement',
    ),
  },
  {
    id: 'ep08-mary-martha',
    episodeNumber: 8,
    seriesId: 'women-of-grace',
    durationMin: 2,
    bgmTrackId: 'story-piano-moonlight',
    bookCode: 'LUK',
    bookSlug: 'luke',
    chapter: 10,
    verseStart: 41,
    verseEnd: 42,
    moods: ['anxious', 'weary', 'rest'],
    accentBg: '#3D3735',
    title: T(
      'You Can Put It Down',
      '你可以先放下来',
      '你可以先放下來',
      'Puedes soltarlo por un momento',
      'Você pode descansar um pouco',
      'Du darfst es aus der Hand legen',
      'Tu peux le déposer un instant',
    ),
  },
  // ── Series B: Timeless Encounters (4) ────────────────────────────────────
  {
    id: 'ep09-elijah-whisper',
    episodeNumber: 9,
    seriesId: 'timeless-encounters',
    durationMin: 2,
    bgmTrackId: 'story-guitar-lullaby',
    bookCode: '1KI',
    bookSlug: 'i-kings',
    chapter: 19,
    verseStart: 5,
    verseEnd: 12,
    moods: ['weary', 'burnout', 'rest'],
    accentBg: '#4A3B31',
    title: T(
      'Rest First, Talk Later',
      '先睡一觉，再往前走',
      '先睡一覺，再往前走',
      'Descansa primero, camina después',
      'Descanse primeiro, caminhe depois',
      'Erst ausruhen, dann weitergehen',
      'Repose-toi d\'abord, marche ensuite',
    ),
  },
  {
    id: 'ep10-calming-storm',
    episodeNumber: 10,
    seriesId: 'timeless-encounters',
    durationMin: 2,
    bgmTrackId: 'story-piano-moonlight',
    bookCode: 'MRK',
    bookSlug: 'mark',
    chapter: 4,
    verseStart: 39,
    verseEnd: 39,
    moods: ['fear', 'anxious', 'peace'],
    accentBg: '#273545',
    title: T(
      'Still in the Same Boat',
      '风浪里，他也在船上',
      '風浪裡，祂也在船上',
      'Él sigue en la misma barca',
      'Ele continua no mesmo barco',
      'Mit dir im selben Boot',
      'Dans la même barque avec toi',
    ),
  },
  {
    id: 'ep11-good-shepherd',
    episodeNumber: 11,
    seriesId: 'timeless-encounters',
    durationMin: 2,
    bgmTrackId: 'story-flute-morning',
    bookCode: 'PSA',
    bookSlug: 'psalms',
    chapter: 23,
    verseStart: 1,
    verseEnd: 4,
    moods: ['peace', 'grief', 'rest'],
    accentBg: '#2F3D34',
    title: T(
      'Through the Quiet Valley',
      '走过幽谷也不必怕',
      '走過幽谷也不必怕',
      'Aun en el valle oscuro',
      'Mesmo no vale escuro',
      'Auch durch das dunkle Tal',
      'Même dans la vallée sombre',
    ),
  },
  {
    id: 'ep12-emmaus-road',
    episodeNumber: 12,
    seriesId: 'timeless-encounters',
    durationMin: 2,
    bgmTrackId: 'story-piano-gnossienne',
    bookCode: 'LUK',
    bookSlug: 'luke',
    chapter: 24,
    verseStart: 32,
    verseEnd: 32,
    moods: ['grief', 'doubt', 'hope'],
    accentBg: '#3D323A',
    title: T(
      'Walking Beside You',
      '原来一路都有陪伴',
      '原來一路都有陪伴',
      'Caminando a tu lado',
      'Caminhando ao seu lado',
      'An deiner Seite unterwegs',
      'Il marchait à tes côtés',
    ),
  },
];

export function bibleStoryCoverUrl(id: string): string {
  return `${BIBLE_STORIES_CDN_BASE}/covers/${id}.webp`;
}

export function bibleStoryJsonUrl(lang: LanguageCode, id: string): string {
  return `${BIBLE_STORIES_CDN_BASE}/${lang}/${id}.json`;
}

export function getBibleStoryMeta(id: string): BibleStoryMeta | undefined {
  return BIBLE_STORIES_CATALOG.find(e => e.id === id);
}

/**
 * Lookup for Touchpoint #2 (BibleScreen chapter ribbon). Matches either book
 * slug ("genesis", "1-samuel") or 3-letter USFM code ("GEN", "1SA").
 */
export function bibleStoryForChapter(bookKey: string, chapter: number): BibleStoryMeta | undefined {
  const norm = bookKey.trim().toLowerCase();
  return BIBLE_STORIES_CATALOG.find(
    e => e.chapter === chapter && (e.bookSlug === norm || e.bookCode.toLowerCase() === norm),
  );
}

/**
 * Picks today's bedtime story (Touchpoint #3 in NightSanctuaryScreen) — cycles
 * gently across restful / calming episodes by day of year.
 */
const BEDTIME_POOL = [
  'ep01-hagar',
  'ep08-mary-martha',
  'ep09-elijah-whisper',
  'ep10-calming-storm',
  'ep11-good-shepherd',
  'ep12-emmaus-road',
] as const;

export function bedtimeStoryForDay(dayOfYear: number): BibleStoryMeta {
  const id = BEDTIME_POOL[Math.abs(dayOfYear) % BEDTIME_POOL.length];
  return getBibleStoryMeta(id) ?? BIBLE_STORIES_CATALOG[0];
}

/** Offline built-in fallback for Episode 1 so first-time readers never stall offline. */
export function fallbackEpisode1(lang: LanguageCode): BibleStoryEpisode {
  const isZhHans = lang === 'zh-Hans';
  const isZhHant = lang === 'zh-Hant';
  if (isZhHans) {
    return {
      schema: 'bible-story-v1',
      id: 'ep01-hagar',
      episodeNumber: 1,
      seriesId: 'women-of-grace',
      seriesTitle: '圣经里的她们',
      title: '他能看到你所有的眼泪',
      subtitle: '创世记 16',
      durationMin: 2,
      bgmTrackId: 'story-harp-orlando',
      bookCode: 'GEN',
      bookSlug: 'genesis',
      chapter: 16,
      verseStart: 13,
      verseEnd: 13,
      verseRefDisplay: '创世记 16:13',
      moods: ['lonely', 'sad', 'unseen'],
      acts: [
        {
          actNumber: 1,
          label: '旷野',
          heading: '一个人走到没路的时候',
          paragraphs: [
            '夏甲离开帐篷的时候，什么也没有带。她是埃及来的使女，怀着孩子，却在家里成了多余的人。受够了冷眼和委屈，她头也不回地往旷野里走。',
            '黄昏的风卷着沙土，她在一眼泉水旁坐下来。她以为这里不会有人找她，也没有人会在乎她的去留。',
          ],
        },
        {
          actNumber: 2,
          label: '相遇',
          heading: '第一次有人叫出她的名字',
          paragraphs: [
            '就在水泉边，神的使者开口叫了她的名字：“夏甲。”在这之前，别人只叫她“使女”，仿佛她没有自己的悲喜。',
            '神没有责怪她逃跑，只是温柔地问她从哪里来、要往哪里去，并告诉她：你受的苦，我已经听见了。',
          ],
        },
        {
          actNumber: 3,
          label: '给今晚的你',
          heading: '你并不是透明人',
          paragraphs: [
            '也许今天你也在人群里觉得孤单，觉得咽下去的委屈没人懂。夏甲的故事提醒我们：哪怕在最偏僻的水泉旁，神也能叫出你的名字。',
          ],
        },
      ],
      keyVerse: {
        display: '创世记 16:13',
        translation: '和合本',
        text: '夏甲就称那对她说话的耶和华为“看顾人的神”。因而说：“在这里我也看见那看顾我的吗？”',
      },
      prayer: {
        heading: '简短祷告',
        body: '主啊，谢谢你一直看着我。把我今天说不出口的疲惫交给你，让我今晚可以安心休息。阿们。',
      },
    };
  }
  if (isZhHant) {
    return {
      schema: 'bible-story-v1',
      id: 'ep01-hagar',
      episodeNumber: 1,
      seriesId: 'women-of-grace',
      seriesTitle: '聖經裡的她們',
      title: '祂能看見你所有的眼淚',
      subtitle: '創世記 16',
      durationMin: 2,
      bgmTrackId: 'story-harp-orlando',
      bookCode: 'GEN',
      bookSlug: 'genesis',
      chapter: 16,
      verseStart: 13,
      verseEnd: 13,
      verseRefDisplay: '創世記 16:13',
      moods: ['lonely', 'sad', 'unseen'],
      acts: [
        {
          actNumber: 1,
          label: '曠野',
          heading: '一個人走到沒路的時候',
          paragraphs: [
            '夏甲離開帳篷的時候，什麼也沒有帶。她是埃及來的使女，懷著孩子，卻在家裡成了多餘的人。受夠了冷眼和委屈，她頭也不回地往曠野裡走。',
            '黃昏的風捲著沙土，她在一眼泉水旁坐下來。她以為這裡不會有人找她，也沒有人會在乎她的去留。',
          ],
        },
        {
          actNumber: 2,
          label: '相遇',
          heading: '第一次有人叫出她的名字',
          paragraphs: [
            '就在水泉邊，神的使者開口叫了她的名字：「夏甲。」在這之前，別人只叫她「使女」，彷彿她沒有自己的悲喜。',
            '神沒有責怪她逃跑，只是溫柔地問她從哪裡來、要往哪裡去，並告訴她：你受的苦，我已經聽見了。',
          ],
        },
        {
          actNumber: 3,
          label: '給今晚的你',
          heading: '你並不是透明人',
          paragraphs: [
            '也許今天你也在人群裡覺得孤單，覺得嚥下去的委屈沒人懂。夏甲的故事提醒我們：哪怕在最偏僻的水泉旁，神也能叫出你的名字。',
          ],
        },
      ],
      keyVerse: {
        display: '創世記 16:13',
        translation: '和合本',
        text: '夏甲就稱那對她說話的耶和華為「看顧人的神」。因而說：「在這裡我也看見那看顧我的嗎？」',
      },
      prayer: {
        heading: '簡短禱告',
        body: '主啊，謝謝祢一直看著我。把我今天說不出口的疲憊交給祢，讓我今晚可以安心休息。阿們。',
      },
    };
  }
  return {
    schema: 'bible-story-v1',
    id: 'ep01-hagar',
    episodeNumber: 1,
    seriesId: 'women-of-grace',
    seriesTitle: 'Women of Grace',
    title: 'The God Who Sees Every Tear',
    subtitle: 'Genesis 16',
    durationMin: 2,
    bgmTrackId: 'story-harp-orlando',
    bookCode: 'GEN',
    bookSlug: 'genesis',
    chapter: 16,
    verseStart: 13,
    verseEnd: 13,
    verseRefDisplay: 'Genesis 16:13',
    moods: ['lonely', 'sad', 'unseen'],
    acts: [
      {
        actNumber: 1,
        label: 'The Wilderness',
        heading: 'Running until there is nowhere left',
        paragraphs: [
          'Nobody had asked Hagar what she wanted. Treated as a servant to carry someone else\'s promise, then met with harshness the moment everything changed, she finally walked out into the desert alone.',
          'By late afternoon she sat beside a quiet spring on the road to Shur, exhausted and certain that nobody back in the tents would even look for her.',
        ],
      },
      {
        actNumber: 2,
        label: 'The Spring',
        heading: 'Called by her own name',
        paragraphs: [
          'At that spring, God spoke to her—and the very first thing He used was her name. Not "the servant." Hagar.',
          'He did not scold her for running. He asked where she had come from and where she was going, and told her He had heard every bit of her misery.',
        ],
      },
      {
        actNumber: 3,
        label: 'For You Tonight',
        heading: 'You are never invisible',
        paragraphs: [
          'If today left you feeling overlooked or carrying quiet tears nobody noticed, remember Hagar by the spring. God knows your name, and He sees you right where you sit.',
        ],
      },
    ],
    keyVerse: {
      display: 'Genesis 16:13',
      translation: 'BSB',
      text: 'So Hagar gave this name to the LORD who had spoken to her: "You are the God who sees me," for she said, "Here I have seen the One who sees me!"',
    },
    prayer: {
      heading: 'A short prayer',
      body: 'Lord, thank You for seeing every quiet tear I carried today. Hold my tired heart tonight and let me rest in Your peace. Amen.',
    },
  };
}
