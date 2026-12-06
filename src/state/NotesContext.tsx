import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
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

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then(raw => { if (raw) setNotes(JSON.parse(raw)); })
      .catch(() => {})
      .finally(() => { setHydrated(true); });
  }, []);

  const persist = (next: Note[]) => {
    setNotes(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };

  const value = useMemo<NotesState>(() => ({
    hydrated,
    notes,
    addNote: (text, verse, kind) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      logEvent('note_add', { kind: kind ?? 'note', has_verse: !!verse });
      persist([
        {
          id: String(Date.now()),
          text: trimmed,
          savedAt: new Date().toISOString(),
          verseRef: verse?.ref,
          verseText: verse?.text,
          kind,
        },
        ...notes,
      ]);
    },
    editNote: (id, text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const target = notes.find(n => n.id === id);
      if (!target || target.text === trimmed) return; // no-op when unchanged
      persist(notes.map(n =>
        n.id === id ? { ...n, text: trimmed, editedAt: new Date().toISOString() } : n,
      ));
    },
    removeNote: (id) => persist(notes.filter((n) => n.id !== id)),
  }), [hydrated, notes]);

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error('useNotes must be used inside NotesProvider');
  return ctx;
}
