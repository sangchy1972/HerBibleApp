import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logEvent } from '../services/firebase';
import type { Rect } from './FirstRunTourContext';
import {
  LEXICON_GUIDE_DEFAULT, LEXICON_GUIDE_SEEN, parseLexiconGuide, lexiconGuideDue, lexiconGuideSheetEligible,
  notePopupShown as recordPopupShown, noteLongPressed, noteSheetShown, noteAcknowledged, type LexiconGuidePersisted,
} from './lexiconGuide';

// Lexicon (word-study) guide — the stage machine and the plumbing between
// four parties (rules in state/lexiconGuide.ts):
//   • BibleScreen          picks the target word in the first verse, lends the
//                          verse row's measurer, reports the long-press and
//                          the things that end the spotlight (drawer, player,
//                          verse toolbar, chapter change).
//   • LexiconGuideTrigger  hosted by BibleScreen; takes the coordinator slot.
//   • LexiconGuideHost     app root; draws the popup, then the spotlight.
//   • LexiconSheet         renders the sheet callout itself.
// Stages: idle → popup ("Show me" → word; "Not now" → idle) → word → idle.
// The popup burns one of the three shows on DISPLAY (notePopupShown) and
// that is the guide's `lexicon_guide_start`; `lexicon_guide_end` fires only
// for a guide that started — an attempt whose card never painted ends
// silently (that is how `end` once outnumbered `start`). begin() spends only
// the session's one attempt and re-checks the cadence, because a trigger can
// remount while the slot is still granted. Same conventions as
// BibleGuideContext: a synchronous stageRef mirror.

const KEY = 'lexiconGuide:v1';

// Module-level on purpose: a provider remount (the cloud-restore tree epoch)
// must not hand out the guide a second time in the same session.
let sessionShown = false;

export type LexiconGuideStage = 'idle' | 'popup' | 'word';
export interface LexiconGuideTarget { verse: number; index: number; text: string }

interface LexiconGuideState {
  ready: boolean;
  stage: LexiconGuideStage;
  /** Bumps on every begin — the host keys the overlay on it so its shared values start fresh. */
  epoch: number;
  persisted: LexiconGuidePersisted;
  shownThisSession: boolean;
  focused: boolean;
  setFocused: (v: boolean) => void;
  target: LexiconGuideTarget | null;
  setTarget: (t: LexiconGuideTarget | null) => void;
  setMeasurer: (fn: (() => Promise<Rect | null>) | null) => void;
  measureTarget: () => Promise<Rect | null>;
  /** BibleScreen's toast — used only when the spotlight could not be placed. */
  setFallbackHint: (fn: (() => void) | null) => void;
  /** Starts the guide at the popup. False when the cadence (re-checked here) says no. */
  begin: () => boolean;
  /** The popup card is on screen — burns one of the three shows. */
  notePopupShown: () => void;
  /** "Show me" on the popup → the spotlight step. */
  showMe: () => void;
  dismiss: (how: string) => void;
  /** A word was long-pressed (the sheet is opening). Ends the guide as a success. */
  noteSheetOpened: () => void;
  sheetHintEligible: boolean;
  noteSheetHintShown: () => void;
  ackSheetHint: () => void;
}

const Ctx = createContext<LexiconGuideState | null>(null);

export function LexiconGuideProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  // Assume fully seen until storage says otherwise — the same "unreadable →
  // behave as seen" stance as the other guides.
  const [persisted, setPersisted] = useState<LexiconGuidePersisted>(LEXICON_GUIDE_SEEN);
  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;
  const save = useCallback((next: LexiconGuidePersisted) => {
    persistedRef.current = next;
    setPersisted(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(raw => { const p = parseLexiconGuide(raw); persistedRef.current = p; setPersisted(p); })
      .catch(() => {})
      .finally(() => { readyRef.current = true; setReady(true); });
  }, []);

  const [stage, setStage] = useState<LexiconGuideStage>('idle');
  const stageRef = useRef<LexiconGuideStage>('idle');
  const go = useCallback((next: LexiconGuideStage) => { stageRef.current = next; setStage(next); }, []);
  const [epoch, setEpoch] = useState(0);
  const epochRef = useRef(0);
  epochRef.current = epoch;
  // The epoch whose popup painted — only that guide has a `start` to end.
  const startedEpochRef = useRef(-1);
  const [shownThisSession, setShownThisSession] = useState(sessionShown);
  const [focused, setFocused] = useState(false);

  const [target, setTargetState] = useState<LexiconGuideTarget | null>(null);
  const targetRef = useRef<LexiconGuideTarget | null>(null);
  const measurerRef = useRef<(() => Promise<Rect | null>) | null>(null);
  const fallbackRef = useRef<(() => void) | null>(null);
  const setMeasurer = useCallback((fn: (() => Promise<Rect | null>) | null) => { measurerRef.current = fn; }, []);
  const measureTarget = useCallback(
    () => (measurerRef.current ? measurerRef.current() : Promise.resolve<Rect | null>(null)),
    [],
  );
  const setFallbackHint = useCallback((fn: (() => void) | null) => { fallbackRef.current = fn; }, []);

  const finish = useCallback((how: string) => {
    if (stageRef.current === 'idle') return;
    if (startedEpochRef.current === epochRef.current) logEvent('lexicon_guide_end', { how, at_step: stageRef.current });
    if (how === 'anchor_unmeasurable') { try { fallbackRef.current?.(); } catch {} }
    go('idle');
  }, [go]);

  // A different verse (the chapter changed under the guide) ends it; the
  // same target reported again is a no-op, so a re-render never dismisses.
  const setTarget = useCallback((t: LexiconGuideTarget | null) => {
    const cur = targetRef.current;
    const same = !!cur && !!t && cur.verse === t.verse && cur.index === t.index && cur.text === t.text;
    if (same || (!cur && !t)) return;
    targetRef.current = t;
    setTargetState(t);
    if (stageRef.current !== 'idle') finish('chapter_changed');
  }, [finish]);

  const begin = useCallback((): boolean => {
    if (stageRef.current !== 'idle' || sessionShown || !readyRef.current) return false;
    const p = persistedRef.current;
    if (p.acknowledged || p.longPressed || !lexiconGuideDue(p, Date.now())) return false;
    if (!targetRef.current) return false;
    // The session's one attempt is spent here; the lifetime show only in
    // notePopupShown, once the card is really on screen.
    sessionShown = true;
    setShownThisSession(true);
    setEpoch(e => e + 1);
    logEvent('lexicon_guide_attempt', {});
    go('popup');
    return true;
  }, [go]);

  const notePopupShown = useCallback(() => {
    if (stageRef.current !== 'popup') return;
    if (startedEpochRef.current === epochRef.current) return;   // once per attempt
    startedEpochRef.current = epochRef.current;
    const p = persistedRef.current;
    save(recordPopupShown(p, Date.now()));
    logEvent('lexicon_guide_start', { show: p.shows.length + 1 });
  }, [save]);

  const showMe = useCallback(() => {
    if (stageRef.current !== 'popup') return;
    logEvent('lexicon_guide_step', { step: 'word' });
    go('word');
  }, [go]);

  // The three writes below wait for hydration: before storage has been read,
  // `persisted` is the "fully seen" placeholder, and saving it would retire the
  // guide for good on a long-press made in the first few hundred milliseconds.
  const noteSheetOpened = useCallback(() => {
    const p = persistedRef.current;
    if (readyRef.current && !p.longPressed) save(noteLongPressed(p));
    if (stageRef.current !== 'idle') finish('long_pressed');
  }, [save, finish]);

  const noteSheetHintShown = useCallback(() => {
    if (!readyRef.current) return;
    const p = persistedRef.current;
    save(noteSheetShown(p));
    logEvent('lexicon_guide_sheet_hint', { show: p.sheetShown + 1 });
  }, [save]);

  const ackSheetHint = useCallback(() => {
    if (!readyRef.current) return;
    save(noteAcknowledged(persistedRef.current));
    logEvent('lexicon_guide_ack', {});
  }, [save]);

  // Leaving the tab mid-guide ends it — a card or scrim waiting on a screen
  // she is no longer looking at is the failure the reader guide guards against too.
  useEffect(() => {
    if (!focused && stageRef.current !== 'idle') finish('left_bible');
  }, [focused, finish]);

  const sheetHintEligible = ready && lexiconGuideSheetEligible(persisted);

  const value = useMemo<LexiconGuideState>(() => ({
    ready, stage, epoch, persisted, shownThisSession, focused, setFocused, target, setTarget,
    setMeasurer, measureTarget, setFallbackHint, begin, notePopupShown, showMe, dismiss: finish, noteSheetOpened,
    sheetHintEligible, noteSheetHintShown, ackSheetHint,
  }), [ready, stage, epoch, persisted, shownThisSession, focused, target, setTarget, setMeasurer,
       measureTarget, setFallbackHint, begin, notePopupShown, showMe, finish, noteSheetOpened, sheetHintEligible,
       noteSheetHintShown, ackSheetHint]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLexiconGuide(): LexiconGuideState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLexiconGuide must be used inside LexiconGuideProvider');
  return ctx;
}
