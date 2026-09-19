import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { logEvent } from '../services/firebase';
import { FALSE_FRIENDS_CARDS, FALSE_FRIENDS_DECK_VERSION } from '../constants/falseFriendsDeck';
import { FALSE_FRIENDS_PLAN_SLUG, type FalseFriendCard, type FalseFriendsProgress, type QuizOption } from '../constants/falseFriends';
import { deckStats, nextCardId, recordAnswer, recordCompleted, type DeckStats } from '../services/falseFriends';
import { getRemoteFlag, hydrateRemoteFlags, loadCachedRemoteFlags, subscribeRemoteFlags } from '../services/remoteFlags';
import { usePlanCompletion } from './PlanCompletionContext';

// The False Friends deck (dev-guide §11e): progress per card, the install id
// that seeds the option order, the analytics that measure each card, and the
// one plan record the finished deck is worth. Storage is the only I/O; the
// cards are bundled.

const PROGRESS_KEY = 'falseFriends:progress:v1';
const INSTALL_KEY = 'falseFriends:install:v1';
const DONE_KEY = 'falseFriends:deck-done:v1';
const FLAG = 'falseFriends';

function newInstallId(): string {
  try {
    // expo-crypto is a guarded require: an older dev client without it must
    // not crash — a Math.random v4 is a fine seed for a non-cryptographic shuffle.
    const Crypto = require('expo-crypto') as { randomUUID?: () => string };
    const id = Crypto.randomUUID?.();
    if (id) return id;
  } catch { /* fallback below */ }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

interface FalseFriendsState {
  hydrated: boolean;
  /** The remote kill switch (fail-open). The home card and the entry points hide when false. */
  enabled: boolean;
  installId: string;
  cards: readonly FalseFriendCard[];
  cardById: (id: string) => FalseFriendCard | null;
  progress: FalseFriendsProgress;
  stats: DeckStats;
  /** "Continue where you left off" — null once every card is finished. */
  nextId: string | null;
  deckDone: boolean;
  answer: (id: string, option: QuizOption, msToAnswer: number) => void;
  complete: (id: string, totalMs: number) => void;
  /** card_view / explanation_opened / deep_note_opened / card_abandoned. */
  event: (name: string, id: string, params?: Record<string, string | number>) => void;
}

const Ctx = createContext<FalseFriendsState | null>(null);
const byId = new Map(FALSE_FRIENDS_CARDS.map(c => [c.id, c]));

export function FalseFriendsProvider({ children }: { children: React.ReactNode }) {
  const plans = usePlanCompletion();
  const [hydrated, setHydrated] = useState(false);
  const [installId, setInstallId] = useState('');
  const [progress, setProgress] = useState<FalseFriendsProgress>({});
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [deckDone, setDeckDone] = useState(false);
  const deckDoneRef = useRef(false);
  const [enabled, setEnabled] = useState(() => getRemoteFlag(FLAG, true));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [rawP, rawI, rawD] = await Promise.all([AsyncStorage.getItem(PROGRESS_KEY), AsyncStorage.getItem(INSTALL_KEY), AsyncStorage.getItem(DONE_KEY), loadCachedRemoteFlags()]);
        if (!alive) return;
        let p: FalseFriendsProgress = {};
        try { const parsed = JSON.parse(rawP ?? '{}') as unknown; if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) p = parsed as FalseFriendsProgress; } catch { /* start empty */ }
        progressRef.current = p;
        setProgress(p);
        let id = rawI ?? '';
        if (!id) { id = newInstallId(); setItemCritical(INSTALL_KEY, id).catch(() => {}); }
        setInstallId(id);
        deckDoneRef.current = rawD === '1';
        setDeckDone(rawD === '1');
      } catch {
        // An unreadable store: the deck still works for this session, with a
        // fresh install id so the option order is at least stable from here on.
        if (alive) setInstallId(prev => prev || newInstallId());
      } finally { if (alive) setHydrated(true); }
    })();
    return () => { alive = false; };
  }, []);

  // The kill switch: read the cache now, refresh after the launch has settled.
  useEffect(() => {
    const off = subscribeRemoteFlags(() => setEnabled(getRemoteFlag(FLAG, true)));
    const t = setTimeout(() => { void hydrateRemoteFlags(); }, 9000);
    return () => { off(); clearTimeout(t); };
  }, []);

  const persist = useCallback((next: FalseFriendsProgress) => {
    progressRef.current = next;
    setProgress(next);
    setItemCritical(PROGRESS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const stats = useMemo(() => deckStats(FALSE_FRIENDS_CARDS, progress), [progress]);
  const nextId = useMemo(() => nextCardId(FALSE_FRIENDS_CARDS, progress), [progress]);
  const cardById = useCallback((id: string) => byId.get(id) ?? null, []);

  const base = useCallback((id: string) => ({ deck_version: FALSE_FRIENDS_DECK_VERSION, card_id: id, install_id: installId }), [installId]);
  const event = useCallback((name: string, id: string, params: Record<string, string | number> = {}) => {
    try { logEvent(name, { ...base(id), ...params }); } catch { /* never block the card */ }
  }, [base]);

  const answer = useCallback((id: string, option: QuizOption, msToAnswer: number) => {
    if (!hydrated) return;
    const card = byId.get(id);
    if (!card) return;
    const cur = progressRef.current;
    const next = recordAnswer(cur, id, option, card.rev, Date.now());
    if (next === cur) return;                       // already answered under this rev: the idempotency key
    persist(next);
    event('quiz_answered', id, { chose_modern: option === 'option_modern' ? 1 : 0, ms_to_answer: Math.max(0, Math.round(msToAnswer)), content_rev: card.rev, rank: card.rank });
  }, [hydrated, persist, event]);

  const markDayComplete = plans.markDayComplete;
  const complete = useCallback((id: string, totalMs: number) => {
    if (!hydrated || !byId.has(id)) return;
    const cur = progressRef.current;
    const next = recordCompleted(cur, id, Date.now());
    if (next === cur) return;
    persist(next);
    event('card_completed', id, { total_ms: Math.max(0, Math.round(totalMs)) });
    const s = deckStats(FALSE_FRIENDS_CARDS, next);
    try { logEvent('deck_progress', { deck_version: FALSE_FRIENDS_DECK_VERSION, install_id: installId, cards_completed: s.completed }); } catch {}
  }, [hydrated, persist, event, installId]);

  // The whole deck is one completed plan (badges + Activity), latched once —
  // as an effect, so a device restored at 100/100 without the flag, or a plans
  // store that hydrates a beat late, still gets its record.
  const plansHydrated = plans.hydrated;
  useEffect(() => {
    if (!hydrated || !plansHydrated || !stats.done || deckDoneRef.current) return;
    deckDoneRef.current = true;
    setDeckDone(true);
    setItemCritical(DONE_KEY, '1').catch(() => {});
    markDayComplete(FALSE_FRIENDS_PLAN_SLUG, 1, 1);
    try { logEvent('deck_completed', { deck_version: FALSE_FRIENDS_DECK_VERSION, install_id: installId, cards_completed: stats.completed, modern_chosen_count: stats.modernChosen }); } catch {}
  }, [hydrated, plansHydrated, stats, installId, markDayComplete]);

  const value = useMemo<FalseFriendsState>(() => ({
    hydrated, enabled, installId, cards: FALSE_FRIENDS_CARDS, cardById, progress, stats, nextId, deckDone, answer, complete, event,
  }), [hydrated, enabled, installId, cardById, progress, stats, nextId, deckDone, answer, complete, event]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFalseFriends(): FalseFriendsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFalseFriends must be used inside FalseFriendsProvider');
  return ctx;
}
