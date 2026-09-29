import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent } from '../services/firebase';
import { usePrayer } from './PrayerContext';
import { measureRefInWindow, type Rect } from './FirstRunTourContext';
import { PRAYER_JOURNAL_GUIDE_DONE_KEY, prayerJournalGuideEligible } from './prayerJournalGuide';

// The prayer-journal guide — one spotlight over the home screen's "My Prayers"
// card (rules in state/prayerJournalGuide.ts). Two parties:
//   • PrayerScreen — hosts the trigger (the coordinator slot), registers the
//     card's measurer, the scroll-into-view and the way into the journal; its
//     focus gates the step.
//   • PrayerJournalGuideHost (app root) — draws the overlay, over the tab bar.
//
// ONCE EVER. The done flag burns when the overlay ARMS (SpotlightCoach
// onArmed), not at begin(): an anchor that never settles bails through
// onUnmeasurable without spending her one show (the lexicon guide's rule).
// So that a card that cannot be measured can never loop the request, the
// attempt is capped at one per app session (module-level — survives a
// provider remount).

export type PrayerJournalGuideStage = 'idle' | 'card';

let attemptedThisSession = false;

interface PrayerJournalGuideState {
  ready: boolean;
  stage: PrayerJournalGuideStage;
  /** The trigger's gate — everything but the coordinator's own rules. */
  eligibleNow: boolean;
  /** Granted → show. Returns false when its own re-check refuses (the trigger
   *  then hands the slot straight back). Starts the scroll-into-view. */
  begin: () => boolean;
  /** The overlay is on screen — burn the lifetime flag now. */
  noteArmed: () => void;
  /** Any exit: CTA, "Got it", back, a tap through the hole, the watchdog. */
  finish: (how: string) => void;

  homeFocused: boolean;
  setHomeFocused: (v: boolean) => void;

  registerCardMeasurer: (ref: React.RefObject<View | null>) => void;
  measureCard: () => Promise<Rect | null>;
  setRevealCardHandler: (fn: () => Promise<void>) => void;
  setOpenJournalHandler: (fn: () => void) => void;
  openJournal: () => void;
}

const Ctx = createContext<PrayerJournalGuideState | null>(null);

export function PrayerJournalGuideProvider({ children }: { children: React.ReactNode }) {
  // everPrayed hydrates with the records: pre-hydration it reads false, which
  // is only ever a LATE fire, never a wrong one.
  const { everPrayed } = usePrayer();
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(true);            // assume done until storage says otherwise
  const doneRef = useRef(true);
  doneRef.current = done;
  const [attempted, setAttempted] = useState(attemptedThisSession);
  const [stage, setStage] = useState<PrayerJournalGuideStage>('idle');
  // Synchronous stage mirror — transitions never read a stale render's stage
  // and never run side effects inside an updater (StreakGuideContext's rule).
  const stageRef = useRef<PrayerJournalGuideStage>('idle');
  const go = useCallback((next: PrayerJournalGuideStage) => {
    stageRef.current = next;
    setStage(next);
  }, []);
  const armedRef = useRef(false);
  const [homeFocused, setHomeFocused] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(PRAYER_JOURNAL_GUIDE_DONE_KEY)
      .then(v => setDone(v === '1'))
      .catch(() => setDone(true))                     // storage broken → never nag
      .finally(() => setReady(true));
  }, []);

  const revealRef = useRef<(() => Promise<void>) | null>(null);
  const openRef = useRef<(() => void) | null>(null);
  const setRevealCardHandler = useCallback((fn: () => Promise<void>) => { revealRef.current = fn; }, []);
  const setOpenJournalHandler = useCallback((fn: () => void) => { openRef.current = fn; }, []);
  const openJournal = useCallback(() => { openRef.current?.(); }, []);

  const begin = useCallback((): boolean => {
    if (stageRef.current !== 'idle') return false;
    // Re-check under the grant: a trigger can remount while the slot is still
    // held (the tab tree swap) and would otherwise replay a burned guide.
    if (doneRef.current || attemptedThisSession) return false;
    attemptedThisSession = true;
    setAttempted(true);
    armedRef.current = false;
    go('card');
    // Bring the card into the band; the host's settle sampler tolerates
    // however long the scroll takes (dev-guide §7).
    revealRef.current?.().catch(() => {});
    return true;
  }, [go]);

  const noteArmed = useCallback(() => {
    if (stageRef.current !== 'card' || armedRef.current) return;
    armedRef.current = true;
    doneRef.current = true;
    setDone(true);
    AsyncStorage.setItem(PRAYER_JOURNAL_GUIDE_DONE_KEY, '1').catch(() => {});
    logEvent('prayer_journal_guide_start');
  }, []);

  const finish = useCallback((how: string) => {
    if (stageRef.current === 'idle') return;
    // The 30 s watchdog reports through onUnmeasurable too; once the overlay
    // was up that is a timeout, not a missing anchor. No end event before a
    // start: a bail before arming spent nothing.
    if (armedRef.current) logEvent('prayer_journal_guide_end', { how: how === 'anchor_unmeasurable' ? 'timeout' : how });
    go('idle');
  }, [go]);

  const cardRef = useRef<React.RefObject<View | null> | null>(null);
  const registerCardMeasurer = useCallback((ref: React.RefObject<View | null>) => { cardRef.current = ref; }, []);
  const measureCard = useCallback(
    (): Promise<Rect | null> => (cardRef.current ? measureRefInWindow(cardRef.current) : Promise.resolve(null)),
    [],
  );

  const eligibleNow = ready && stage === 'idle' && !attempted && prayerJournalGuideEligible(done, everPrayed);

  const value = useMemo<PrayerJournalGuideState>(() => ({
    ready, stage, eligibleNow, begin, noteArmed, finish,
    homeFocused, setHomeFocused,
    registerCardMeasurer, measureCard, setRevealCardHandler, setOpenJournalHandler, openJournal,
  }), [ready, stage, eligibleNow, begin, noteArmed, finish, homeFocused,
       registerCardMeasurer, measureCard, setRevealCardHandler, setOpenJournalHandler, openJournal]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrayerJournalGuide(): PrayerJournalGuideState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePrayerJournalGuide must be used inside PrayerJournalGuideProvider');
  return ctx;
}
