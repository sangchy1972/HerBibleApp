import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import {
  PRAYERS_KEY, buildPrayer, applyEdit, applyResolve, applyReopen, applyCheckIn, applyRemove,
  sanitizePrayers, unionPrayers, isVisible,
  type PrayerEntry, type AddPrayerInput, type ResolveInput,
} from '../services/prayerJournal';

// The prayer journal's store (owner 2026-09-24, docs/handoff-prayer-journal.md).
// Its OWN key, `prayers:v1`, never `notes:v1`: a prayer inside the notes array
// would list under "Notes" on every older build that restores the backup, and
// would count toward the note badges (handoff §2.1). Same shape rules as
// notes so the cloud merge (`unionByIdNewestEdit`) is reused unchanged:
// every write stamps `editedAt`; delete is a tombstone; ids are collision-safe.
//
// Writes go through `setItemCritical` (a full Android store frees cache and
// retries instead of silently dropping her prayer) and happen in an effect
// AFTER the state commit — an updater stays pure, and nothing is written
// before the hydration read has landed (a mark that beat the read is unioned
// with the disk copy and written once). Mounted inside the tree that
// `setAppRemountHandler` re-mounts, so a cloud restore re-reads the disk.

interface PrayersState {
  ready: boolean;
  /** Visible entries only (tombstones filtered). */
  prayers: PrayerEntry[];
  addPrayer: (input: AddPrayerInput) => PrayerEntry | null;
  editPrayer: (id: string, patch: { text?: string; forWhom?: string }) => void;
  resolvePrayer: (id: string, r: ResolveInput) => void;
  reopenPrayer: (id: string) => void;
  checkIn: (id: string) => void;
  removePrayer: (id: string) => void;
}

const Ctx = createContext<PrayersState | null>(null);

export function PrayersProvider({ children }: { children: React.ReactNode }) {
  const [all, setAll] = useState<PrayerEntry[]>([]);
  const [ready, setReady] = useState(false);
  const hydrated = useRef(false);
  const dirty = useRef(false);

  // `ready` flips ONLY after a read that succeeded (review 2026-09-25): a
  // rejected read (a transient SQLite failure) used to mark the store ready
  // with nothing in it, and her next prayer would then have overwritten the
  // whole journal on disk — and, through the next backup, in the cloud. A
  // failed read is retried twice; if it never lands the session stays in
  // memory, which loses one session's writes rather than every prayer she
  // ever wrote. A row that parses as garbage is unrecoverable either way and
  // is replaced.
  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const load = async (attempt: number): Promise<void> => {
      let raw: string | null;
      try { raw = await AsyncStorage.getItem(PRAYERS_KEY); } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (raw) {
        let parsed: unknown = null;
        try { parsed = JSON.parse(raw); } catch { parsed = null; }
        if (parsed !== null) {
          const disk = sanitizePrayers(parsed);
          setAll(prev => (prev.length ? unionPrayers(disk, prev) : disk));
        }
      }
      hydrated.current = true;
      setReady(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  // Persist after the commit, once hydrated. `dirty` is set by every writer.
  useEffect(() => {
    if (!ready || !dirty.current) return;
    dirty.current = false;
    setItemCritical(PRAYERS_KEY, JSON.stringify(all)).catch(() => {});
  }, [ready, all]);

  const commit = useCallback((fn: (prev: PrayerEntry[]) => PrayerEntry[]) => {
    setAll(prev => {
      const next = fn(prev);
      if (next !== prev) dirty.current = true;
      return next;
    });
  }, []);

  const addPrayer = useCallback((input: AddPrayerInput): PrayerEntry | null => {
    const entry = buildPrayer(input);
    if (!entry) return null;
    commit(prev => [entry, ...prev]);
    return entry;
  }, [commit]);
  const editPrayer = useCallback((id: string, patch: { text?: string; forWhom?: string }) => commit(prev => applyEdit(prev, id, patch)), [commit]);
  const resolvePrayer = useCallback((id: string, r: ResolveInput) => commit(prev => applyResolve(prev, id, r)), [commit]);
  const reopenPrayer = useCallback((id: string) => commit(prev => applyReopen(prev, id)), [commit]);
  const checkIn = useCallback((id: string) => commit(prev => applyCheckIn(prev, id)), [commit]);
  const removePrayer = useCallback((id: string) => commit(prev => applyRemove(prev, id)), [commit]);

  const prayers = useMemo(() => all.filter(isVisible), [all]);
  const value = useMemo<PrayersState>(() => ({
    ready, prayers, addPrayer, editPrayer, resolvePrayer, reopenPrayer, checkIn, removePrayer,
  }), [ready, prayers, addPrayer, editPrayer, resolvePrayer, reopenPrayer, checkIn, removePrayer]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrayers(): PrayersState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePrayers must be used inside PrayersProvider');
  return ctx;
}
