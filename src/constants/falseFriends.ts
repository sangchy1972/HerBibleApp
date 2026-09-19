// "False Friends" — a learning deck of KJV words that modern readers silently
// misread (dev-guide §11e). One card = one word: the anchor verse with the
// word marked, a two-option quiz she must commit to BEFORE the explanation,
// then the explanation and what the word meant in 1611. English-only content,
// bundled (constants/falseFriendsDeck.ts), no network anywhere in the flow.
import { LOADING_IMG_BASE } from './loadingImages';

export const FALSE_FRIENDS_DECK_ID = 'kjv-false-friends';
/** Progress key for the badges: finishing the whole deck is ONE completed plan. */
export const FALSE_FRIENDS_PLAN_SLUG = 'deck:kjv-false-friends';
/** The home card / index photo — from the loading set, already on the CDN. */
export const FALSE_FRIENDS_PHOTO = 'loading-07.jpg';
export const falseFriendsPhotoUrl = () => `${LOADING_IMG_BASE}/${FALSE_FRIENDS_PHOTO}`;

export type QuizOption = 'option_modern' | 'option_1611';

export interface FalseFriendCard {
  /** Stable identity — progress, analytics and links key on it, never on rank. */
  id: string;
  /** Display order, 1…n, by how often the archaic sense occurs. */
  rank: number;
  word: string;
  /** A display string ("113", "≈200") — never parsed. */
  occurrences: string;
  estimate: boolean;
  /** word: every KJV use carries the 1611 sense; verse: the KJV uses both senses. */
  scope: 'word' | 'verse';
  ref: string;
  book: string;          // the reader's slug
  chapter: number;
  verse: number;
  /** The trimmed quotation, "…" included; `ranges` index into it. */
  display: string;
  full: string;
  fullShown: boolean;    // display === full → no "show whole verse"
  ranges: number[][];    // half-open [start, end) UTF-16 offsets into `display`
  question: string;
  modern: string;
  sense1611: string;
  correct: QuizOption;
  /** markdown-lite: **bold** and *italic* only. */
  explanation: string;
  bullets: string[];
  related: string[];
  /** 8-char hash of the copy; a rewrite discards a stored answer, keeps completion. */
  rev: string;
}

/** What is stored per card (falseFriends:progress:v1). */
export interface FalseFriendRecord {
  answered?: QuizOption;
  rev?: string;
  completed?: boolean;
  at?: number;
}
export type FalseFriendsProgress = Record<string, FalseFriendRecord>;
