import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { logEvent } from '../services/firebase';

export interface Highlight {
  id: string;          // `${translation}:${bookSlug}:${chapter}:${verse}`
  translation: string;
  bookSlug: string;
  bookTitle: string;
  chapter: number;
  verse: number;
  color: string;       // 'rose' | 'lav' | 'amber' | 'sage' | 'sky'
  text: string;
  savedAt: string;
}

interface HighlightsState {
  hydrated: boolean;
  highlights: Record<string, Highlight>;
  count: number;
  /** `source` is analytics-only; we log `verse_highlight` for 'bible' (the
   *  Bible-reader popup) but not 'plan' (per product decision). */
  setHighlight: (h: Omit<Highlight, 'id' | 'savedAt'>, source?: 'bible' | 'plan') => void;
  removeHighlight: (id: string) => void;
  getColor: (translation: string, bookSlug: string, chapter: number, verse: number) => string | undefined;
}

const HighlightsContext = createContext<HighlightsState | null>(null);
const STORAGE_KEY = 'highlights:v1';

const makeId = (translation: string, bookSlug: string, chapter: number, verse: number) =>
  `${translation}:${bookSlug}:${chapter}:${verse}`;

export function HighlightsProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [highlights, setHighlights] = useState<Record<string, Highlight>>({});
  const highlightsRef = useRef<Record<string, Highlight>>({});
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
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const disk = parsed as Record<string, Highlight>;
            setHighlights(prev => {
              const merged = Object.keys(prev).length ? { ...disk, ...prev } : disk;
              highlightsRef.current = merged;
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
    if (!hydrated || !dirty.current) return;
    dirty.current = false;
    setItemCritical(STORAGE_KEY, JSON.stringify(highlights)).catch(() => {});
  }, [hydrated, highlights]);

  const value = useMemo<HighlightsState>(() => ({
    hydrated,
    highlights,
    count: Object.keys(highlights).length,
    setHighlight: (h, source) => {
      const id = makeId(h.translation, h.bookSlug, h.chapter, h.verse);
      const existing = highlightsRef.current[id];
      const togglingOff = !!(existing && existing.color === h.color);
      if (!togglingOff && source === 'bible') {
        logEvent('verse_highlight', { color: h.color, source: 'bible' });
      }
      setHighlights(prev => {
        const cur = prev[id];
        let next: Record<string, Highlight>;
        if (cur && cur.color === h.color) {
          next = { ...prev };
          delete next[id];
        } else {
          next = { ...prev, [id]: { ...h, id, savedAt: new Date().toISOString() } };
        }
        highlightsRef.current = next;
        dirty.current = true;
        return next;
      });
    },
    removeHighlight: (id) => {
      setHighlights(prev => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        highlightsRef.current = next;
        dirty.current = true;
        return next;
      });
    },
    getColor: (translation, bookSlug, chapter, verse) =>
      highlights[makeId(translation, bookSlug, chapter, verse)]?.color,
  }), [hydrated, highlights]);

  return <HighlightsContext.Provider value={value}>{children}</HighlightsContext.Provider>;
}

export function useHighlights() {
  const ctx = useContext(HighlightsContext);
  if (!ctx) throw new Error('useHighlights must be used inside HighlightsProvider');
  return ctx;
}
