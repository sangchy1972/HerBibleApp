import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';
import {
  EMPTY_MEMORY_PROGRESS,
  computeMemoryStreak,
  evaluateMemoryMilestones,
  normalizeRefKey,
  recordMemoryCompletion,
  type MemoryMilestone,
  type MemoryProgressV1,
} from '../services/scriptureMemory';
import { logEvent } from '../services/firebase';

export const SCRIPTURE_MEMORY_KEY = 'scriptureMemory:v1';

interface ScriptureMemoryState {
  ready: boolean;
  progress: MemoryProgressV1;
  streak: number;
  doneToday: boolean;
  masteredCount: number;
  totalSessions: number;
  milestones: MemoryMilestone[];
  isMastered: (ref: string) => boolean;
  recordCompletion: (ref: string, text: string) => MemoryProgressV1;
}

const Ctx = createContext<ScriptureMemoryState | null>(null);

function parseStored(raw: string | null): MemoryProgressV1 {
  if (!raw) return EMPTY_MEMORY_PROGRESS;
  try {
    const p = JSON.parse(raw) as Partial<MemoryProgressV1>;
    if (!p || typeof p !== 'object') return EMPTY_MEMORY_PROGRESS;
    return {
      v: 1,
      completedDates: Array.isArray(p.completedDates)
        ? p.completedDates.filter((d): d is string => typeof d === 'string')
        : [],
      mastered: p.mastered && typeof p.mastered === 'object' ? p.mastered : {},
      totalSessions: Number.isFinite(p.totalSessions) ? Number(p.totalSessions) : 0,
    };
  } catch {
    return EMPTY_MEMORY_PROGRESS;
  }
}

export function ScriptureMemoryProvider({ children }: { children: React.ReactNode }) {
  const [progress, setProgress] = useState<MemoryProgressV1>(EMPTY_MEMORY_PROGRESS);
  const [ready, setReady] = useState(false);
  const todayYmd = useCurrentDayYmd();

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SCRIPTURE_MEMORY_KEY)
      .then(raw => { if (alive) setProgress(parseStored(raw)); })
      .catch(() => {})
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, []);

  const recordCompletion = useCallback((ref: string, text: string): MemoryProgressV1 => {
    const now = new Date();
    const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let updated = EMPTY_MEMORY_PROGRESS;
    setProgress(prev => {
      updated = recordMemoryCompletion(prev, { ref, text, todayYmd: ymd });
      setItemCritical(SCRIPTURE_MEMORY_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
    logEvent('scripture_memory_complete', { ref: ref.slice(0, 48) });
    return updated;
  }, []);

  const value = useMemo<ScriptureMemoryState>(() => {
    const streak = computeMemoryStreak(progress.completedDates, todayYmd);
    const doneToday = progress.completedDates.includes(todayYmd);
    const masteredCount = Object.keys(progress.mastered).length;
    const milestones = evaluateMemoryMilestones(progress, todayYmd);
    return {
      ready,
      progress,
      streak,
      doneToday,
      masteredCount,
      totalSessions: progress.totalSessions,
      milestones,
      isMastered: (ref: string) => Boolean(progress.mastered[normalizeRefKey(ref)]),
      recordCompletion,
    };
  }, [ready, progress, todayYmd, recordCompletion]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useScriptureMemory(): ScriptureMemoryState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useScriptureMemory must be used inside ScriptureMemoryProvider');
  return ctx;
}
