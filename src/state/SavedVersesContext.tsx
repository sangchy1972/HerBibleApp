import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { logEvent } from '../services/firebase';

export interface SavedVerse {
  id: string;
  ref: string;        // e.g. "Psalms 23:1"
  text: string;
  savedAt: string;    // ISO date
}

interface SavedVersesState {
  verses: SavedVerse[];
  addVerse: (ref: string, text: string) => void;
  removeVerse: (id: string) => void;
  hasVerse: (ref: string) => boolean;
}

const SavedVersesContext = createContext<SavedVersesState | null>(null);
const STORAGE_KEY = 'savedVerses';

function unionSavedVerses(disk: SavedVerse[], live: SavedVerse[]): SavedVerse[] {
  const byRef = new Map<string, SavedVerse>();
  for (const v of disk) if (v?.ref) byRef.set(v.ref, v);
  for (const v of live) if (v?.ref) byRef.set(v.ref, v);
  return [...byRef.values()].sort((a, b) => String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? '')));
}

export function SavedVersesProvider({ children }: { children: React.ReactNode }) {
  const [verses, setVerses] = useState<SavedVerse[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const dirty = useRef(false);
  const versesRef = useRef<SavedVerse[]>([]);
  versesRef.current = verses;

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
            const disk = parsed as SavedVerse[];
            setVerses(prev => (prev.length ? unionSavedVerses(disk, prev) : disk));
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
    setItemCritical(STORAGE_KEY, JSON.stringify(verses)).catch(() => {});
  }, [hydrated, verses]);

  const value = useMemo<SavedVersesState>(() => ({
    verses,
    addVerse: (ref, text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (versesRef.current.some(v => v.ref === ref)) return;   // already saved → no event
      logEvent('verse_save', {});
      setVerses(prev => {
        if (prev.some(v => v.ref === ref)) return prev;
        dirty.current = true;
        return [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ref, text: trimmed, savedAt: new Date().toISOString() }, ...prev];
      });
    },
    removeVerse: (id) => {
      setVerses(prev => {
        const next = prev.filter(v => v.id !== id);
        if (next.length === prev.length) return prev;
        dirty.current = true;
        return next;
      });
    },
    hasVerse: (ref) => verses.some(v => v.ref === ref),
  }), [verses]);

  return <SavedVersesContext.Provider value={value}>{children}</SavedVersesContext.Provider>;
}

export function useSavedVerses() {
  const ctx = useContext(SavedVersesContext);
  if (!ctx) throw new Error('useSavedVerses must be used inside SavedVersesProvider');
  return ctx;
}
