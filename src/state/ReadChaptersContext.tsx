import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { logEvent } from '../services/firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
// Progress writes go through the storage guard: a full Android disk drops the
// re-fetchable caches and retries instead of losing the write silently.
import { setItemCritical } from '../services/storageBudget';
import { CANONICAL_BOOK_SLUGS, chaptersInBook } from '../constants/bibleBookNames';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';

export const TOTAL_BIBLE_CHAPTERS = 1189;
export const TOTAL_BIBLE_BOOKS = 66;

const STORAGE_KEY = 'readChapters:v1';
const DATES_STORAGE_KEY = 'readChapters:dates:v1';
// ymd → chapters marked completed that day. Feeds the Weekly Recap's
// "chapters this week" (owner 2026-09-05: reading = mark-as-completed
// count, not minutes). Kept as a rolling ~5-week map so it can't grow
// unboundedly. Counts start accruing from the build that ships this —
// the first recap after updating honestly shows a partial week.
const DAILY_COUNTS_KEY = 'readChapters:dailyCounts:v1';
const DAILY_COUNTS_KEEP_DAYS = 35;
// ymd → the chapter keys marked completed that day, for the Activity timeline
// (owner 2026-09-06: "读完了哪些圣经的书"). Same rolling window as the counts;
// record-forward like them, so older days show a count but no names.
const DAILY_CHAPTERS_KEY = 'readChapters:dailyChapters:v1';

const keyOf = (bookSlug: string, chapter: number) => `${bookSlug}:${chapter}`;
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Consecutive days ending today (or yesterday with one-day grace) where the
// user actually opened a chapter — distinct from ActivityContext.streak,
// which only proves the app was launched.
function readingStreakOf(dates: Set<string>): number {
  if (dates.size === 0) return 0;
  const cur = new Date();
  if (!dates.has(ymd(cur))) cur.setDate(cur.getDate() - 1);
  let s = 0;
  while (dates.has(ymd(cur))) { s++; cur.setDate(cur.getDate() - 1); }
  return s;
}

interface ReadChaptersState {
  hydrated: boolean;
  read: Set<string>;
  chaptersRead: number;
  booksTouched: number;
  /** Number of Bible books where ALL canonical chapters (1..chaptersInBook) are marked read. */
  booksCompleted: number;
  percent: number;
  readDates: Set<string>;
  readToday: boolean;
  readingStreak: number;
  /** ymd → chapters marked completed that day (rolling ~5 weeks). */
  dailyCounts: Readonly<Record<string, number>>;
  /** ymd → `book:chapter` keys marked completed that day (rolling ~5 weeks). */
  dailyChapters: Readonly<Record<string, string[]>>;
  markRead: (bookSlug: string, chapter: number) => void;
  /** Revert a chapter to unread (user "Mark as unread"). Progress counters
   *  derive from the read set, so they update automatically. Reading-date
   *  history is left intact — un-completing one chapter shouldn't erase the
   *  fact the user read on that day. */
  markUnread: (bookSlug: string, chapter: number) => void;
  isRead: (bookSlug: string, chapter: number) => boolean;
}

const ReadChaptersContext = createContext<ReadChaptersState | null>(null);

function pruneCounts(next: Record<string, number>): Record<string, number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - DAILY_COUNTS_KEEP_DAYS);
  const floor = ymd(cutoff);
  const pruned: Record<string, number> = {};
  for (const [k, v] of Object.entries(next)) if (k >= floor && v > 0) pruned[k] = v;
  return pruned;
}

function pruneChapters(next: Record<string, string[]>): Record<string, string[]> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - DAILY_COUNTS_KEEP_DAYS);
  const floor = ymd(cutoff);
  const pruned: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(next)) if (k >= floor && v.length) pruned[k] = v;
  return pruned;
}

export function ReadChaptersProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [read, setRead] = useState<Set<string>>(new Set());
  const [readDates, setReadDates] = useState<Set<string>>(new Set());
  const [dailyCounts, setDailyCounts] = useState<Record<string, number>>({});
  const [dailyChapters, setDailyChapters] = useState<Record<string, string[]>>({});
  const readRef = useRef(read);
  const readDatesRef = useRef(readDates);
  const dailyCountsRef = useRef(dailyCounts);
  const dailyChaptersRef = useRef(dailyChapters);
  const dirtyRead = useRef(false);
  const dirtyDates = useRef(false);
  const dirtyCounts = useRef(false);
  const dirtyChapters = useRef(false);
  const todayYmd = useCurrentDayYmd();

  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const load = async (attempt: number): Promise<void> => {
      let rawRead: string | null, rawDates: string | null, rawCounts: string | null, rawChapters: string | null;
      try {
        [rawRead, rawDates, rawCounts, rawChapters] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(DATES_STORAGE_KEY),
          AsyncStorage.getItem(DAILY_COUNTS_KEY),
          AsyncStorage.getItem(DAILY_CHAPTERS_KEY),
        ]);
      } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (rawChapters) {
        try {
          const parsed = JSON.parse(rawChapters) as Record<string, unknown>;
          if (parsed && typeof parsed === 'object') {
            const disk: Record<string, string[]> = {};
            for (const [k, v] of Object.entries(parsed)) {
              if (Array.isArray(v)) disk[k] = v.filter((x): x is string => typeof x === 'string');
            }
            setDailyChapters(prev => {
              const merged: Record<string, string[]> = { ...disk };
              for (const [k, v] of Object.entries(prev)) {
                merged[k] = [...new Set([...(merged[k] ?? []), ...v])];
              }
              dailyChaptersRef.current = merged;
              return merged;
            });
          }
        } catch {}
      }
      if (rawRead) {
        try {
          const disk = JSON.parse(rawRead) as string[];
          if (Array.isArray(disk)) {
            setRead(prev => {
              const merged = prev.size ? new Set([...disk, ...prev]) : new Set(disk);
              readRef.current = merged;
              return merged;
            });
          }
        } catch {}
      }
      if (rawDates) {
        try {
          const disk = JSON.parse(rawDates) as string[];
          if (Array.isArray(disk)) {
            setReadDates(prev => {
              const merged = prev.size ? new Set([...disk, ...prev]) : new Set(disk);
              readDatesRef.current = merged;
              return merged;
            });
          }
        } catch {}
      }
      if (rawCounts) {
        try {
          const parsed = JSON.parse(rawCounts) as Record<string, number>;
          if (parsed && typeof parsed === 'object') {
            setDailyCounts(prev => {
              const merged: Record<string, number> = { ...parsed };
              for (const [k, v] of Object.entries(prev)) {
                merged[k] = Math.max(merged[k] ?? 0, v);
              }
              dailyCountsRef.current = merged;
              return merged;
            });
          }
        } catch {}
      }
      setHydrated(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!hydrated || !dirtyRead.current) return;
    dirtyRead.current = false;
    setItemCritical(STORAGE_KEY, JSON.stringify([...read])).catch(() => {});
  }, [hydrated, read]);

  useEffect(() => {
    if (!hydrated || !dirtyDates.current) return;
    dirtyDates.current = false;
    setItemCritical(DATES_STORAGE_KEY, JSON.stringify([...readDates])).catch(() => {});
  }, [hydrated, readDates]);

  useEffect(() => {
    if (!hydrated || !dirtyCounts.current) return;
    dirtyCounts.current = false;
    setItemCritical(DAILY_COUNTS_KEY, JSON.stringify(dailyCounts)).catch(() => {});
  }, [hydrated, dailyCounts]);

  useEffect(() => {
    if (!hydrated || !dirtyChapters.current) return;
    dirtyChapters.current = false;
    setItemCritical(DAILY_CHAPTERS_KEY, JSON.stringify(dailyChapters)).catch(() => {});
  }, [hydrated, dailyChapters]);

  const value = useMemo<ReadChaptersState>(() => {
    // `todayYmd` ticks at midnight & on foreground so readToday / readingStreak
    // stay fresh when the app stays warm across midnight.
    const today = todayYmd;
    const byBook = new Map<string, Set<number>>();
    for (const entry of read) {
      const sep = entry.indexOf(':');
      if (sep <= 0) continue;
      const slug = entry.slice(0, sep);
      const ch = Number(entry.slice(sep + 1));
      if (!Number.isInteger(ch) || ch < 1) continue;
      let set = byBook.get(slug);
      if (!set) { set = new Set(); byBook.set(slug, set); }
      set.add(ch);
    }
    let booksCompleted = 0;
    for (const slug of CANONICAL_BOOK_SLUGS) {
      const total = chaptersInBook(slug);
      const set = byBook.get(slug);
      if (!set || set.size < total) continue;
      let valid = 0;
      for (const ch of set) if (ch >= 1 && ch <= total) valid += 1;
      if (valid >= total) booksCompleted += 1;
    }
    return {
      hydrated,
      read,
      chaptersRead: read.size,
      booksTouched: byBook.size,
      booksCompleted,
      percent: Math.min(100, Math.round((read.size / TOTAL_BIBLE_CHAPTERS) * 100)),
      readDates,
      readToday: readDates.has(today),
      readingStreak: readingStreakOf(readDates),
      dailyCounts,
      dailyChapters,
      markRead: (bookSlug, chapter) => {
        const nowToday = ymd(new Date());
        const k = keyOf(bookSlug, chapter);
        if (!readRef.current.has(k)) {
          const nextRead = new Set(readRef.current);
          nextRead.add(k);
          readRef.current = nextRead;
          dirtyRead.current = true;
          setRead(nextRead);
          // The reader's one event (2026-10-02): until now reading was only
          // visible through saves and highlights.
          logEvent('chapter_read', { book: bookSlug, chapter });
          // Recap counter & daily chapter list — only on a genuine unread→read
          // transition, deduped so re-marking never creates ghost duplicates.
          const prevList = dailyChaptersRef.current[nowToday] ?? [];
          if (!prevList.includes(k)) {
            const nextChapters = pruneChapters({ ...dailyChaptersRef.current, [nowToday]: [...prevList, k] });
            dailyChaptersRef.current = nextChapters;
            dirtyChapters.current = true;
            setDailyChapters(nextChapters);
            const nextCounts = pruneCounts({ ...dailyCountsRef.current, [nowToday]: (dailyCountsRef.current[nowToday] ?? 0) + 1 });
            dailyCountsRef.current = nextCounts;
            dirtyCounts.current = true;
            setDailyCounts(nextCounts);
          }
        }
        if (!readDatesRef.current.has(nowToday)) {
          const nextDates = new Set(readDatesRef.current);
          nextDates.add(nowToday);
          readDatesRef.current = nextDates;
          dirtyDates.current = true;
          setReadDates(nextDates);
        }
      },
      markUnread: (bookSlug, chapter) => {
        const nowToday = ymd(new Date());
        const k = keyOf(bookSlug, chapter);
        if (readRef.current.has(k)) {
          const nextRead = new Set(readRef.current);
          nextRead.delete(k);
          readRef.current = nextRead;
          dirtyRead.current = true;
          setRead(nextRead);
          // Only unwind today's counter & chapter list when THIS exact chapter
          // was marked read today — unmarking an older chapter leaves today's
          // reading credit intact, and removing from dailyChapters prevents
          // ghost / duplicate rows in the Activity timeline.
          const todayList = dailyChaptersRef.current[nowToday] ?? [];
          if (todayList.includes(k)) {
            const filtered = todayList.filter(x => x !== k);
            const nextChapters = pruneChapters({ ...dailyChaptersRef.current, [nowToday]: filtered });
            dailyChaptersRef.current = nextChapters;
            dirtyChapters.current = true;
            setDailyChapters(nextChapters);
            const cur = dailyCountsRef.current[nowToday] ?? 0;
            if (cur > 0) {
              const nextCounts = pruneCounts({ ...dailyCountsRef.current, [nowToday]: cur - 1 });
              dailyCountsRef.current = nextCounts;
              dirtyCounts.current = true;
              setDailyCounts(nextCounts);
            }
          }
        }
      },
      isRead: (bookSlug, chapter) => read.has(keyOf(bookSlug, chapter)),
    };
  }, [hydrated, read, readDates, dailyCounts, dailyChapters, todayYmd]);

  return <ReadChaptersContext.Provider value={value}>{children}</ReadChaptersContext.Provider>;
}

export function useReadChapters() {
  const ctx = useContext(ReadChaptersContext);
  if (!ctx) throw new Error('useReadChapters must be used inside ReadChaptersProvider');
  return ctx;
}
