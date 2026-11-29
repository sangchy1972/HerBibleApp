// Pure 66-book Bible Reading Map progress calculations.
// Consumes `ReadChaptersContext.read` (`Set<"${bookSlug}:${chapter}">`) and the
// canonical Protestant canon order + chapter counts from `bibleBookNames.ts`.

import { CANONICAL_BOOK_SLUGS, chaptersInBook } from '../constants/bibleBookNames';
import { TOTAL_BIBLE_CHAPTERS } from '../state/ReadChaptersContext';

export type Testament = 'OT' | 'NT';

export interface BookMapItem {
  slug: string;
  /** 1-based canonical ordinal (1–66). */
  ordinal: number;
  testament: Testament;
  totalChapters: number;
  readCount: number;
  /** 0–100 rounded percentage. */
  percent: number;
  completed: boolean;
  /** Sorted 1-based chapter numbers marked read in this book. */
  readChapters: number[];
  /** First unread chapter (1..totalChapters), or 1 when the book is 100% read. */
  nextUnreadChapter: number;
}

export interface TestamentSummary {
  readChapters: number;
  totalChapters: number;
  percent: number;
  booksCompleted: number;
  totalBooks: number;
}

export interface BibleReadingMapSummary {
  overall: {
    readChapters: number;
    totalChapters: number;
    percent: number;
    booksCompleted: number;
    booksTouched: number;
    totalBooks: number;
  };
  ot: TestamentSummary;
  nt: TestamentSummary;
  books: BookMapItem[];
}

export function buildBibleReadingMap(read: ReadonlySet<string>): BibleReadingMapSummary {
  // Index read chapters by book slug in O(|read|) once.
  const byBook = new Map<string, Set<number>>();
  for (const key of read) {
    const sep = key.indexOf(':');
    if (sep <= 0) continue;
    const slug = key.slice(0, sep);
    const ch = Number(key.slice(sep + 1));
    if (!Number.isInteger(ch) || ch < 1) continue;
    let set = byBook.get(slug);
    if (!set) {
      set = new Set<number>();
      byBook.set(slug, set);
    }
    set.add(ch);
  }

  let otRead = 0;
  let otTotal = 0;
  let otCompleted = 0;
  let ntRead = 0;
  let ntTotal = 0;
  let ntCompleted = 0;
  let booksTouched = 0;

  const books: BookMapItem[] = CANONICAL_BOOK_SLUGS.map((slug, idx) => {
    const testament: Testament = idx < 39 ? 'OT' : 'NT';
    const totalChapters = chaptersInBook(slug);
    const rawSet = byBook.get(slug);
    const validRead: number[] = [];
    if (rawSet) {
      for (const ch of rawSet) {
        if (ch >= 1 && ch <= totalChapters) validRead.push(ch);
      }
      validRead.sort((a, b) => a - b);
    }
    const readCount = validRead.length;
    const completed = readCount >= totalChapters;
    if (readCount > 0) booksTouched++;

    const readSet = new Set(validRead);
    let nextUnreadChapter = 1;
    if (!completed) {
      for (let ch = 1; ch <= totalChapters; ch++) {
        if (!readSet.has(ch)) {
          nextUnreadChapter = ch;
          break;
        }
      }
    }

    if (testament === 'OT') {
      otRead += readCount;
      otTotal += totalChapters;
      if (completed) otCompleted++;
    } else {
      ntRead += readCount;
      ntTotal += totalChapters;
      if (completed) ntCompleted++;
    }

    return {
      slug,
      ordinal: idx + 1,
      testament,
      totalChapters,
      readCount,
      percent: Math.min(100, Math.round((readCount / totalChapters) * 100)),
      completed,
      readChapters: validRead,
      nextUnreadChapter,
    };
  });

  const totalRead = otRead + ntRead;
  const totalChapters = otTotal + ntTotal || TOTAL_BIBLE_CHAPTERS;

  return {
    overall: {
      readChapters: totalRead,
      totalChapters,
      percent: Math.min(100, Math.round((totalRead / totalChapters) * 100)),
      booksCompleted: otCompleted + ntCompleted,
      booksTouched,
      totalBooks: books.length,
    },
    ot: {
      readChapters: otRead,
      totalChapters: otTotal,
      percent: otTotal > 0 ? Math.min(100, Math.round((otRead / otTotal) * 100)) : 0,
      booksCompleted: otCompleted,
      totalBooks: 39,
    },
    nt: {
      readChapters: ntRead,
      totalChapters: ntTotal,
      percent: ntTotal > 0 ? Math.min(100, Math.round((ntRead / ntTotal) * 100)) : 0,
      booksCompleted: ntCompleted,
      totalBooks: 27,
    },
    books,
  };
}
