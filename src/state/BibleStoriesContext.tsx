import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BIBLE_STORIES_CATALOG,
  type BibleStoryEpisode,
  type BibleStoryMeta,
} from '../constants/bibleStoriesCatalog';
import {
  loadBibleStoryEpisode,
  readCompletedBibleStories,
  saveCompletedBibleStories,
} from '../services/bibleStoriesService';
import { useUILanguage } from './UILanguageContext';
import type { LanguageCode } from './TranslationsContext';

interface BibleStoriesState {
  completedIds: string[];
  completedCount: number;
  totalCount: number;
  hydrated: boolean;
  isCompleted: (id: string) => boolean;
  markCompleted: (id: string) => void;
  nextUnreadEpisode: () => BibleStoryMeta;
  loadEpisode: (id: string) => Promise<BibleStoryEpisode>;
}

const Ctx = createContext<BibleStoriesState | null>(null);

export function BibleStoriesProvider({ children }: { children: React.ReactNode }) {
  const { lang } = useUILanguage();
  const langKey = lang as LanguageCode;
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const completedRef = useRef<string[]>([]);
  completedRef.current = completedIds;

  useEffect(() => {
    let alive = true;
    readCompletedBibleStories().then(ids => {
      if (!alive) return;
      setCompletedIds(ids);
      setHydrated(true);
    });
    return () => { alive = false; };
  }, []);

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);

  const isCompleted = useCallback((id: string) => completedRef.current.includes(id), []);

  const markCompleted = useCallback((id: string) => {
    if (completedRef.current.includes(id)) return;
    const next = [...completedRef.current, id];
    completedRef.current = next;
    setCompletedIds(next);
    void saveCompletedBibleStories(next);
  }, []);

  const nextUnreadEpisode = useCallback((): BibleStoryMeta => {
    const unread = BIBLE_STORIES_CATALOG.find(e => !completedSet.has(e.id));
    return unread ?? BIBLE_STORIES_CATALOG[0];
  }, [completedSet]);

  const loadEpisode = useCallback(
    (id: string) => loadBibleStoryEpisode(langKey, id),
    [langKey],
  );

  const value = useMemo<BibleStoriesState>(() => ({
    completedIds,
    completedCount: completedIds.length,
    totalCount: BIBLE_STORIES_CATALOG.length,
    hydrated,
    isCompleted,
    markCompleted,
    nextUnreadEpisode,
    loadEpisode,
  }), [completedIds, hydrated, isCompleted, markCompleted, nextUnreadEpisode, loadEpisode]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBibleStories(): BibleStoriesState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useBibleStories must be used inside BibleStoriesProvider');
  return ctx;
}
