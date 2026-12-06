import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';

export interface Bookmark {
  id: string;          // `${translation}:${bookSlug}:${chapter}`
  translation: string;
  bookSlug: string;
  bookTitle: string;
  chapter: number;
  savedAt: string;
}

interface BookmarksState {
  bookmarks: Bookmark[];
  count: number;
  toggleBookmark: (params: { translation: string; bookSlug: string; bookTitle: string; chapter: number }) => void;
  isBookmarked: (translation: string, bookSlug: string, chapter: number) => boolean;
  removeBookmark: (id: string) => void;
}

const BookmarksContext = createContext<BookmarksState | null>(null);
const STORAGE_KEY = 'bookmarks:v1';

const makeId = (translation: string, bookSlug: string, chapter: number) =>
  `${translation}:${bookSlug}:${chapter}`;

function unionBookmarks(disk: Bookmark[], live: Bookmark[]): Bookmark[] {
  const byId = new Map<string, Bookmark>();
  for (const b of disk) if (b?.id) byId.set(b.id, b);
  for (const b of live) if (b?.id) byId.set(b.id, b);
  return [...byId.values()].sort((a, b) => String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? '')));
}

export function BookmarksProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const dirty = useRef(false);

  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const load = async (attempt: number): Promise<void> => {
      let raw: string | null;
      try { raw = await AsyncStorage.getItem(STORAGE_KEY); } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const disk = parsed as Bookmark[];
            setBookmarks(prev => (prev.length ? unionBookmarks(disk, prev) : disk));
          }
        } catch {}
      }
      setHydrated(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!hydrated || !dirty.current) return;
    dirty.current = false;
    setItemCritical(STORAGE_KEY, JSON.stringify(bookmarks)).catch(() => {});
  }, [hydrated, bookmarks]);

  const value = useMemo<BookmarksState>(() => ({
    bookmarks,
    count: bookmarks.length,
    toggleBookmark: ({ translation, bookSlug, bookTitle, chapter }) => {
      const id = makeId(translation, bookSlug, chapter);
      setBookmarks(prev => {
        dirty.current = true;
        if (prev.some(b => b.id === id)) return prev.filter(b => b.id !== id);
        return [
          { id, translation, bookSlug, bookTitle, chapter, savedAt: new Date().toISOString() },
          ...prev,
        ];
      });
    },
    isBookmarked: (translation, bookSlug, chapter) =>
      bookmarks.some(b => b.id === makeId(translation, bookSlug, chapter)),
    removeBookmark: (id) => {
      setBookmarks(prev => {
        const next = prev.filter(b => b.id !== id);
        if (next.length === prev.length) return prev;
        dirty.current = true;
        return next;
      });
    },
  }), [bookmarks]);

  return <BookmarksContext.Provider value={value}>{children}</BookmarksContext.Provider>;
}

export function useBookmarks() {
  const ctx = useContext(BookmarksContext);
  if (!ctx) throw new Error('useBookmarks must be used inside BookmarksProvider');
  return ctx;
}
