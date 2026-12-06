import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { logEvent } from '../services/firebase';

export type NoteKind = 'reflection' | 'note';

export interface Note {
  id: string;
  text: string;
  /** When she wrote it. Stable across edits — the Profile card and the list
   *  show it as "the day of this note"; `editedAt` carries the last edit. */
  savedAt: string;
  editedAt?: string;
  verseRef?: string;
  verseText?: string;
  kind?: NoteKind;
}

interface NotesState {
  hydrated: boolean;
  notes: Note[];
  addNote: (text: string, verse?: { ref: string; text: string }, kind?: NoteKind) => void;
  editNote: (id: string, text: string) => void;
  removeNote: (id: string) => void;
}

const NotesContext = createContext<NotesState | null>(null);
const STORAGE_KEY = 'notes:v1';

function unionNotes(disk: Note[], live: Note[]): Note[] {
  const byId = new Map<string, Note>();
  for (const n of disk) if (n?.id) byId.set(n.id, n);
  for (const n of live) if (n?.id) byId.set(n.id, n);
  return [...byId.values()].sort((a, b) => String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? '')));
}

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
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
            const disk = parsed as Note[];
            setNotes(prev => (prev.length ? unionNotes(disk, prev) : disk));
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
    setItemCritical(STORAGE_KEY, JSON.stringify(notes)).catch(() => {});
  }, [hydrated, notes]);

  const value = useMemo<NotesState>(() => ({
    hydrated,
    notes,
    addNote: (text, verse, kind) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      logEvent('note_add', { kind: kind ?? 'note', has_verse: !!verse });
      const entry: Note = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: trimmed,
        savedAt: new Date().toISOString(),
        verseRef: verse?.ref,
        verseText: verse?.text,
        kind,
      };
      setNotes(prev => {
        dirty.current = true;
        return [entry, ...prev];
      });
    },
    editNote: (id, text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setNotes(prev => {
        const target = prev.find(n => n.id === id);
        if (!target || target.text === trimmed) return prev;
        dirty.current = true;
        return prev.map(n =>
          n.id === id ? { ...n, text: trimmed, editedAt: new Date().toISOString() } : n,
        );
      });
    },
    removeNote: (id) => {
      setNotes(prev => {
        const next = prev.filter(n => n.id !== id);
        if (next.length === prev.length) return prev;
        dirty.current = true;
        return next;
      });
    },
  }), [hydrated, notes]);

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error('useNotes must be used inside NotesProvider');
  return ctx;
}
