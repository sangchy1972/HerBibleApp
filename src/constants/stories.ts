// "Her Story" — a short first-person story every three days, delivered on the
// home screen under the verse card (dev-guide §11d). Constants, CDN paths and
// the shapes the build script (scripts/build_stories.mjs) writes.
//
// The catalogue lives at stories/v<N>/index.json (append-only, the ONE key
// that is overwritten) and each article at stories/v<N>/<lang>/<id>.json
// (immutable). A shape change goes to the next /vN with STORIES_VERSION.
import { LOADING_IMG_BASE } from './loadingImages';

export const STORIES_CDN_BASE = 'https://verses.everlandapps.com/stories/v2';
export const STORIES_VERSION = 2;
export const STORY_CADENCE_DAYS = 3;
/** Progress key: a finished story is one PlanCompletion record under this prefix. */
export const STORY_SLUG_PREFIX = 'story:';
export const storySlug = (id: string) => `${STORY_SLUG_PREFIX}${id}`;
export const isStorySlug = (slug: string) => slug.startsWith(STORY_SLUG_PREFIX);
export const storyIdFromSlug = (slug: string) => slug.slice(STORY_SLUG_PREFIX.length);

export const storyIndexUrl = () => `${STORIES_CDN_BASE}/index.json`;
export const storyArticleUrl = (lang: string, id: string) => `${STORIES_CDN_BASE}/${lang}/${encodeURIComponent(id)}.json`;
/** The card / reader photo: one of the loading-screen set, already on the CDN. */
export const storyPhotoUrl = (file: string) => `${LOADING_IMG_BASE}/${file}`;

export interface StoryRef { book: string; chapter: number; verse: number }   // KJV coordinate, app slug
export interface StoryIndexPiece {
  n: number;                      // 1-based position in the series
  id: string;
  theme: string;
  photo: string;                  // loading-NN.jpg
  ref: StoryRef;
  title: Record<string, string>;  // per UI language
  intro: Record<string, string>;
  minutes: Record<string, number>;
}
export interface StoryIndex { v: number; updated: string; count: number; cadenceDays: number; pieces: StoryIndexPiece[] }
export interface StoryParagraph { id: string; text: string }
export interface StoryArticle {
  id: string;
  n: number;
  lang: string;
  title: string;
  intro: string;
  ref: StoryRef;
  verse: string;                  // the clause the story turns on when it sits inside the app's verse, else the whole verse
  verseSource: string;
  excerpt: boolean;
  verseAfter: string;             // the paragraph id the scripture block follows
  paragraphs: StoryParagraph[];
  minutes: number;
}

/** A language's field, falling back to English, then to the first value. */
export function storyText(map: Record<string, string> | undefined, lang: string): string {
  if (!map) return '';
  return map[lang] || map.en || Object.values(map)[0] || '';
}
