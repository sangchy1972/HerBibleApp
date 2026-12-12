import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, InteractionManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { cachedStoryIndex, refreshStoryIndex } from '../services/storiesService';
import { storyPosition, pickCurrentStory, isYmd, type StoryPosition } from '../services/storySchedule';
import { storySlug, type StoryIndex, type StoryIndexPiece } from '../constants/stories';
import { STORIES_BUNDLED_INDEX } from '../constants/storiesBundled';
import { usePlanCompletion } from './PlanCompletionContext';
import { useCurrentDayYmd, todayYmd as todayYmdNow } from '../hooks/useCurrentDayYmd';
import { logEvent } from '../services/firebase';

// "Her Story" (dev-guide §11d): which story is current on THIS device, which
// are open, and whether she has finished them. The anchor is the local date
// the feature first ran here (`story:start-ymd:v1`, merged by minYmd in a
// cloud restore); finishing a story is one PlanCompletion record under the
// reserved `story:` slug — the plan badges count it, and nothing else has to.

export const STORY_START_KEY = 'story:start-ymd:v1';
// The first CDN look at the catalogue, after the launch has settled.
const INDEX_FIRST_REFRESH_MS = 8000;

interface StoriesState {
  /** The anchor is known (read from storage or just written). */
  ready: boolean;
  index: StoryIndex;
  position: StoryPosition;
  /** The story the home card shows; null only for an empty catalogue. */
  current: StoryIndexPiece | null;
  /** Every open story, newest first — the archive. */
  unlocked: StoryIndexPiece[];
  pieceById: (id: string) => StoryIndexPiece | null;
  isRead: (id: string) => boolean;
  /** Finishing a story: counted once, as one completed plan. */
  complete: (id: string) => void;
  /** Force a catalogue refresh (e.g. when a caught-up reader opens the Archive). */
  refreshNow: () => void;
}

const Ctx = createContext<StoriesState | null>(null);

export function StoriesProvider({ children }: { children: React.ReactNode }) {
  const todayYmd = useCurrentDayYmd();
  const plans = usePlanCompletion();
  const [startYmd, setStartYmd] = useState<string | null>(null);
  const [index, setIndex] = useState<StoryIndex>(STORIES_BUNDLED_INDEX);

  // The anchor: read once; a fresh install stamps today. `todayYmd` is read
  // through a ref so the effect runs exactly once.
  const todayRef = useRef(todayYmd);
  todayRef.current = todayYmd;
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORY_START_KEY)
      .then(raw => {
        if (!alive) return;
        if (isYmd(raw)) { setStartYmd(raw); return; }
        const today = todayRef.current;
        setStartYmd(today);
        setItemCritical(STORY_START_KEY, today).catch(() => {});
      })
      .catch(() => { if (alive) setStartYmd(todayRef.current); });
    return () => { alive = false; };
  }, []);

  // The catalogue: the stored copy at once; the CDN once a local day —
  // first well past the cold-start window (stability playbook: nothing new
  // in the first frames), then on every foreground. The foreground read asks
  // the clock itself: the day hook's own listener may not have re-rendered
  // yet, and a stale ymd would skip the refresh the day roll is for.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    let resumeTask: { cancel?: () => void } | null = null;
    const refresh = () => { refreshStoryIndex(todayYmdNow()).then(i => { if (alive) setIndex(i); }).catch(() => {}); };
    cachedStoryIndex().then(i => {
      if (!alive) return;
      setIndex(i);
      const task = InteractionManager.runAfterInteractions(() => {
        timer = setTimeout(() => { if (alive) refresh(); }, INDEX_FIRST_REFRESH_MS);
      });
      // an unmount before the interactions settle drops the task too
      if (!alive) task.cancel();
    }).catch(() => {});
    // Defer foreground-resume catalog refresh past the warm/hot-start first frame.
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') {
        if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
        resumeTask?.cancel?.();
        resumeTask = null;
        return;
      }
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTask?.cancel?.();
      resumeTask = InteractionManager.runAfterInteractions(() => {
        resumeTimer = setTimeout(() => {
          resumeTimer = null;
          if (alive && AppState.currentState === 'active') refresh();
        }, 1400);
      });
    });
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (resumeTimer) clearTimeout(resumeTimer);
      resumeTask?.cancel?.();
      sub.remove();
    };
  }, []);

  const refreshNow = useCallback(() => {
    refreshStoryIndex(todayYmdNow(), true).then(i => setIndex(i)).catch(() => {});
  }, []);

  const position = useMemo(
    () => storyPosition({ startYmd: startYmd ?? todayYmd, todayYmd, count: index.count, cadence: index.cadenceDays }),
    [startYmd, todayYmd, index.count, index.cadenceDays],
  );
  const unlockedAsc = useMemo(() => index.pieces.slice(0, position.unlocked), [index.pieces, position.unlocked]);
  const unlocked = useMemo(() => [...unlockedAsc].reverse(), [unlockedAsc]);

  const pieceById = useCallback((id: string) => index.pieces.find(p => p.id === id) ?? null, [index.pieces]);
  const isDayComplete = plans.isDayComplete;
  const isRead = useCallback((id: string) => isDayComplete(storySlug(id), 1), [isDayComplete]);
  const current = useMemo(() => {
    if (unlockedAsc.length === 0) return null;
    if (!plans.hydrated) return unlockedAsc[unlockedAsc.length - 1] ?? null;
    return pickCurrentStory(unlockedAsc, isRead);
  }, [unlockedAsc, plans.hydrated, isRead]);
  const markDayComplete = plans.markDayComplete;
  const complete = useCallback((id: string) => {
    const piece = index.pieces.find(p => p.id === id);
    if (!piece || isDayComplete(storySlug(id), 1)) return;
    markDayComplete(storySlug(id), 1, 1);
    try { logEvent('story_complete', { id, n: piece.n }); } catch {}
  }, [index.pieces, isDayComplete, markDayComplete]);

  const value = useMemo<StoriesState>(() => ({
    ready: startYmd != null, index, position, current, unlocked, pieceById, isRead, complete, refreshNow,
  }), [startYmd, index, position, current, unlocked, pieceById, isRead, complete, refreshNow]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStories(): StoriesState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStories must be used inside StoriesProvider');
  return ctx;
}
