// Parallel / Compare Versions — pure verse-alignment + free-preview access gate.
//
// Aligns verses from a secondary Bible edition onto the active (primary)
// chapter using the shared canonical (KJV) versification coordinate system in
// `constants/versification.ts`. Handles Luther 1912 (`de`) and Louis Segond
// 1910 (`fr`) Psalm offsets (+1/+2) as well as Luther's Joel 2-4 and Malachi
// 3-4 chapter splits so verses never drift out of alignment side-by-side.

import { fromCanonicalVerse, toCanonicalVerse } from '../constants/versification';
import type { Verse } from './bibleService';

export type ParallelAccessState =
  | 'unlocked'          // Premium subscriber (areAdsRemoved) — unlimited chapters
  | 'preview_available' // Non-premium, has not yet started the 1-chapter free preview
  | 'preview_active'    // Non-premium, currently reading their 1 free preview chapter
  | 'paywall';          // Non-premium, moved past the 1 free preview chapter

export function parallelChapterKey(bookSlug: string, chapter: number): string {
  return `${bookSlug}:${chapter}`;
}

export function resolveParallelAccess(opts: {
  isPremium: boolean;
  previewChapterKey: string | null;
  currentChapterKey: string;
}): ParallelAccessState {
  if (opts.isPremium) return 'unlocked';
  if (!opts.previewChapterKey) return 'preview_available';
  if (opts.previewChapterKey === opts.currentChapterKey) return 'preview_active';
  return 'paywall';
}

/**
 * Determine which chapter number(s) must be fetched from `secondaryCode` to
 * cover every verse in `primaryChapter` of `primaryCode`.
 *
 * Almost always returns `[primaryChapter]`, except for Luther (`de`) Joel and
 * Malachi where a single chapter spans or shifts across chapter boundaries.
 */
export function secondaryChaptersNeeded(
  primaryCode: string,
  secondaryCode: string,
  bookSlug: string,
  primaryChapter: number,
  primaryVerses: readonly Pick<Verse, 'verse'>[],
): number[] {
  if (primaryCode === secondaryCode || primaryVerses.length === 0) {
    return [primaryChapter];
  }
  const chapters = new Set<number>();
  for (const v of primaryVerses) {
    const canonical = toCanonicalVerse(primaryCode, bookSlug, primaryChapter, v.verse);
    if (!canonical) continue;
    const mapped = fromCanonicalVerse(secondaryCode, bookSlug, canonical.chapter, canonical.verse);
    chapters.add(mapped.chapter);
  }
  if (chapters.size === 0) return [primaryChapter];
  return Array.from(chapters).sort((a, b) => a - b);
}

/**
 * Map each primary verse number in `primaryVerses` to its aligned verse text
 * from `secondaryByChapter` (keyed by secondary chapter number).
 */
export function alignParallelVerses(
  primaryCode: string,
  secondaryCode: string,
  bookSlug: string,
  primaryChapter: number,
  primaryVerses: readonly Pick<Verse, 'verse'>[],
  secondaryByChapter: Readonly<Record<number, readonly Verse[]>>,
): Map<number, { text: string; secondaryVerse: number; secondaryChapter: number }> {
  const indexByChapter = new Map<number, Map<number, string>>();
  for (const [chKey, list] of Object.entries(secondaryByChapter)) {
    const chNum = Number(chKey);
    const map = new Map<number, string>();
    for (const v of list) map.set(v.verse, v.text);
    indexByChapter.set(chNum, map);
  }

  const aligned = new Map<number, { text: string; secondaryVerse: number; secondaryChapter: number }>();
  for (const pv of primaryVerses) {
    const canonical = toCanonicalVerse(primaryCode, bookSlug, primaryChapter, pv.verse);
    if (!canonical) continue;
    const target = fromCanonicalVerse(secondaryCode, bookSlug, canonical.chapter, canonical.verse);
    const text = indexByChapter.get(target.chapter)?.get(target.verse);
    if (text) {
      aligned.set(pv.verse, {
        text,
        secondaryVerse: target.verse,
        secondaryChapter: target.chapter,
      });
    }
  }
  return aligned;
}
