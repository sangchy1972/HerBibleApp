import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { setItemCritical } from '../services/storageBudget';
import { logEvent } from '../services/firebase';
import { FALSE_FRIENDS_CARDS, FALSE_FRIENDS_DECKS, FALSE_FRIENDS_DECK_VERSION } from '../constants/falseFriendsDeck';
import {
  FALSE_FRIENDS_DECK_IDS, falseFriendsPlanSlug,
  type FalseFriendCard, type FalseFriendsDeck, type FalseFriendsDeckId, type FalseFriendsProgress, type QuizOption,
} from '../constants/falseFriends';
import { deckStats, nextCardId, recordAnswer, recordCompleted, type DeckStats } from '../services/falseFriends';
import { getRemoteFlag, hydrateRemoteFlags, loadCachedRemoteFlags, subscribeRemoteFlags } from '../services/remoteFlags';
import { usePlanCompletion } from './PlanCompletionContext';

// The False Friends deck (dev-guide §11e): progress per card, the install id
// that seeds the option order, the analytics that measure each card, and the
// one plan record the finished deck is worth. Storage is the only I/O; the
// cards are bundled.

const PROGRESS_KEY = 'falseFriends:progress:v1';
const INSTALL_KEY = 'falseFriends:install:v1';
// One "plan recorded" latch per deck; Deck I keeps its original key.
const doneKey = (deck: FalseFriendsDeckId) => (deck === 'kjv-false-friends' ? 'falseFriends:deck-done:v1' : `falseFriends:deck-done:v1:${deck}`);
const FLAG = 'falseFriends';
type DoneMap = Record<FalseFriendsDeckId, boolean>;
const NO_DONE: DoneMap = { 'kjv-false-friends': false, 'kjv-false-friends-2': false };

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
  /** Every card, Deck I then Deck II. */
  cards: readonly FalseFriendCard[];
  decks: readonly FalseFriendsDeck[];
  cardById: (id: string) => FalseFriendCard | null;
  progress: FalseFriendsProgress;
  statsByDeck: Record<FalseFriendsDeckId, DeckStats>;
  /** The deck she is working through: Deck I until it is complete, then Deck II (addendum §A3.4). */
  currentDeck: FalseFriendsDeckId;
  /** Stats of `currentDeck` — what the home card and the index header show. */
  stats: DeckStats;
  /** Both decks finished. */
  allDone: boolean;
  /** "Continue where you left off" — the lowest unfinished rank of Deck I, then of Deck II; null once every card is finished. */
  nextId: string | null;
  nextIdIn: (deck: FalseFriendsDeckId) => string | null;
  /** Per deck: the plan record has been written. */
  deckDone: DoneMap;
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
  const [deckDone, setDeckDone] = useState<DoneMap>(NO_DONE);
  const deckDoneRef = useRef<DoneMap>(NO_DONE);
  const [enabled, setEnabled] = useState(() => getRemoteFlag(FLAG, true));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [pairs] = await Promise.all([
          AsyncStorage.multiGet([
            PROGRESS_KEY,
            INSTALL_KEY,
            doneKey('kjv-false-friends'),
            doneKey('kjv-false-friends-2'),
          ]),
          loadCachedRemoteFlags(),
        ]);
        const [rawP, rawI, rawD1, rawD2] = pairs.map(([, v]) => v);
        if (!alive) return;
        let p: FalseFriendsProgress = {};
        try { const parsed = JSON.parse(rawP ?? '{}') as unknown; if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) p = parsed as FalseFriendsProgress; } catch { /* start empty */ }
        progressRef.current = p;
        setProgress(p);
        let id = rawI ?? '';
        if (!id) { id = newInstallId(); setItemCritical(INSTALL_KEY, id).catch(() => {}); }
        setInstallId(id);
        const done: DoneMap = { 'kjv-false-friends': rawD1 === '1', 'kjv-false-friends-2': rawD2 === '1' };
        deckDoneRef.current = done;
        setDeckDone(done);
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

  const statsByDeck = useMemo(() => {
    const out = {} as Record<FalseFriendsDeckId, DeckStats>;
    for (const d of FALSE_FRIENDS_DECKS) out[d.id] = deckStats(d.cards, progress);
    return out;
  }, [progress]);
  const currentDeck: FalseFriendsDeckId = statsByDeck['kjv-false-friends'].done ? 'kjv-false-friends-2' : 'kjv-false-friends';
  const stats = statsByDeck[currentDeck];
  const allDone = FALSE_FRIENDS_DECK_IDS.every(d => statsByDeck[d].done);
  const nextId = useMemo(() => nextCardId(FALSE_FRIENDS_CARDS, progress), [progress]);
  const nextIdIn = useCallback((deck: FalseFriendsDeckId) => {
    const d = FALSE_FRIENDS_DECKS.find(x => x.id === deck);
    return d ? nextCardId(d.cards, progressRef.current) : null;
    // progressRef is read at call time; `progress` in the deps keeps callers fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);
  const cardById = useCallback((id: string) => byId.get(id) ?? null, []);

  // `deck` on every event is the discriminator between the decks (addendum §A5);
  // `deck_version` is a content version the two decks share.
  const base = useCallback((id: string) => ({
    deck: byId.get(id)?.deck ?? 'kjv-false-friends', deck_version: FALSE_FRIENDS_DECK_VERSION, card_id: id, install_id: installId,
  }), [installId]);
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
    event('card_quiz_answered', id, { chose_modern: option === 'option_modern' ? 1 : 0, ms_to_answer: Math.max(0, Math.round(msToAnswer)), content_rev: card.rev, rank: card.rank });
  }, [hydrated, persist, event]);

  const markDayComplete = plans.markDayComplete;
  const complete = useCallback((id: string, totalMs: number) => {
    if (!hydrated || !byId.has(id)) return;
    const cur = progressRef.current;
    const next = recordCompleted(cur, id, Date.now());
    if (next === cur) return;
    persist(next);
    // One event per completed card; the deck's running total rides on it
    // (`deck_progress` and the S4 `deep_note_opened` used to fire alongside —
    // three rows for one tap, 2026-10-02).
    const deck = byId.get(id)?.deck ?? 'kjv-false-friends';
    const deckCards = FALSE_FRIENDS_DECKS.find(d => d.id === deck)?.cards ?? FALSE_FRIENDS_CARDS;
    const s = deckStats(deckCards, next);
    event('card_completed', id, { total_ms: Math.max(0, Math.round(totalMs)), cards_completed: s.completed });
  }, [hydrated, persist, event]);

  // Each whole deck is one completed plan (badges + Activity), latched once
  // per deck — as an effect, so a device restored at 100/100 without the flag,
  // or a plans store that hydrates a beat late, still gets its record.
  const plansHydrated = plans.hydrated;
  useEffect(() => {
    if (!hydrated || !plansHydrated) return;
    for (const deck of FALSE_FRIENDS_DECK_IDS) {
      const s = statsByDeck[deck];
      if (!s.done || deckDoneRef.current[deck]) continue;
      deckDoneRef.current = { ...deckDoneRef.current, [deck]: true };
      setDeckDone(deckDoneRef.current);
      setItemCritical(doneKey(deck), '1').catch(() => {});
      markDayComplete(falseFriendsPlanSlug(deck), 1, 1);
      try { logEvent('deck_completed', { deck, deck_version: FALSE_FRIENDS_DECK_VERSION, install_id: installId, cards_completed: s.completed, modern_chosen_count: s.modernChosen }); } catch {}
    }
  }, [hydrated, plansHydrated, statsByDeck, installId, markDayComplete]);

  const value = useMemo<FalseFriendsState>(() => ({
    hydrated, enabled, installId, cards: FALSE_FRIENDS_CARDS, decks: FALSE_FRIENDS_DECKS, cardById, progress,
    statsByDeck, currentDeck, stats, allDone, nextId, nextIdIn, deckDone, answer, complete, event,
  }), [hydrated, enabled, installId, cardById, progress, statsByDeck, currentDeck, stats, allDone, nextId, nextIdIn, deckDone, answer, complete, event]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFalseFriends(): FalseFriendsState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useFalseFriends must be used inside FalseFriendsProvider');
  return ctx;
}
