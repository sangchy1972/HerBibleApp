import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';

// Lifetime count of share actions — verses or plans the user has shared.
// Used by the Achievement evaluator (Share the Word, Faithful Sower).
const STORAGE_KEY = 'shares:count';

interface ShareState {
  hydrated: boolean;
  shareCount: number;
  recordShare: () => void;
}

const Ctx = createContext<ShareState | null>(null);

export function ShareProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [shareCount, setShareCount] = useState(0);
  const dirtyRef = useRef(false);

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
      const n = raw ? parseInt(raw, 10) : 0;
      const disk = Number.isFinite(n) && n > 0 ? n : 0;
      setShareCount(prev => disk + prev);
      setHydrated(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!hydrated || !dirtyRef.current) return;
    dirtyRef.current = false;
    setItemCritical(STORAGE_KEY, String(shareCount)).catch(() => {});
  }, [hydrated, shareCount]);

  const value = useMemo<ShareState>(() => ({
    hydrated,
    shareCount,
    recordShare: () => {
      setShareCount(prev => {
        dirtyRef.current = true;
        return prev + 1;
      });
    },
  }), [hydrated, shareCount]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShare() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useShare must be used inside ShareProvider');
  return ctx;
}
