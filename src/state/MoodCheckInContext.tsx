import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Mood } from '../components/MoodEmoji';
import { logEvent } from '../services/firebase';
import { useOnboarding } from './OnboardingContext';
import { useFirstRunTour } from './FirstRunTourContext';
import { useCurrentDayYmd } from '../hooks/useCurrentDayYmd';

const STORAGE_KEY_V2 = 'mood:v2';
const STORAGE_KEY_V1 = 'mood:v1';
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;
// How long after landing on the tabs the mood sheet starts rising. 600 → 1800 ms
// (per user): the home screen's own section cascade runs ~725 ms, so the old
// delay had the sheet climbing THROUGH that animation — it read as "already
// sitting there when I arrived". Now home settles, holds for a beat, and then
// the sheet glides up.
const OPEN_DELAY_MS = 1800;

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The verse the check-in showed for this day: the pool id, the edition it
 *  was read in and the localised reference — enough for the home card to
 *  name it and the day sheet to bring the text back (services/moodVerses). */
export interface MoodVerseRef { id: string; edition: string; ref: string }

/** One day's mood + optional note. `at` is the ms timestamp of the last write
 *  (0 for entries migrated from the noteless v1 store). A new pick drops the
 *  verse — it belonged to the mood she had before. */
export interface MoodEntry { mood: Mood; note?: string; at: number; editedAt?: number; verse?: MoodVerseRef }

interface PersistedV2 {
  entries: Record<string, MoodEntry>;   // 'YYYY-MM-DD' → entry
  lastShownAt: number;                   // ms timestamp the prompt last opened
}

const DEFAULT: PersistedV2 = { entries: {}, lastShownAt: 0 };
export type PromptMode = 'auto' | 'manual' | null;

// Should the daily prompt open right now? Pure so the mount-trigger effect and
// the exposed `shouldShow` share one definition.
function computeShouldShow(state: PersistedV2, now = Date.now()): boolean {
  const today = todayKey();
  if (state.entries[today]) return false;                 // already logged today
  const last = new Date(state.lastShownAt || 0);
  const lastKey = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
  if (state.lastShownAt === 0 || lastKey !== today) return true;   // first ever / first today
  return now - state.lastShownAt >= EIGHT_HOURS_MS;        // shown+skipped today → re-show after 8h
}

interface MoodCheckInState {
  ready: boolean;
  entries: Record<string, MoodEntry>;
  /** DERIVED date→mood view; keeps calendar/stats consumers simple. */
  picks: Record<string, Mood>;
  todayMood: Mood | null;
  todayNote: string | null;
  totalCheckIns: number;
  /** The daily bottom-sheet is visible. Read by the global <MoodCheckInSheet>. */
  promptVisible: boolean;
  /** How it opened: 'auto' = the daily timer (goes through the nudge
   *  coordinator); 'manual' = she tapped the home card (bypasses arbitration —
   *  a request she made must never be refused or replayed later). */
  promptMode: PromptMode;
  openPrompt: () => void;
  closePrompt: () => void;
  /** Burn today's flag — called by the sheet once it is really on screen. */
  markShownNow: () => void;
  shouldShow: () => boolean;
  markShown: () => void;
  recordPick: (mood: Mood, note?: string) => void;
  /** Record/change any day's mood — powers make-up check-ins + day-detail edits. */
  recordPickFor: (dateKey: string, mood: Mood, note?: string) => void;
  /** Remember the verse today's check-in showed (no-op without a today entry). */
  attachTodayVerse: (verse: MoodVerseRef) => void;
  entryFor: (dateKey: string) => MoodEntry | null;
}

const Ctx = createContext<MoodCheckInState | null>(null);

export function MoodCheckInProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedV2>(DEFAULT);
  const stateRef = useRef<PersistedV2>(DEFAULT);
  stateRef.current = state;
  const [ready, setReady] = useState(false);
  const dirtyRef = useRef(false);
  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const promptVisible = promptMode !== null;
  // Tracks the last (dayYmd, lastShownAt) cycle we evaluated so the daily
  // prompt fires at most once per cycle, while still re-arming automatically
  // across midnight or on foreground return ≥ 8h after a skip.
  const firedCycleRef = useRef<string | null>(null);
  const [resumeTick, setResumeTick] = useState(0);

  // Load v2; migrate a v1 store once if that's all we have. Retries transient
  // storage errors and unions any pre-hydration live writes with disk.
  useEffect(() => {
    let live = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const mergeHydrated = (disk: PersistedV2, prev: PersistedV2): PersistedV2 => ({
      entries: { ...disk.entries, ...prev.entries },
      lastShownAt: Math.max(disk.lastShownAt || 0, prev.lastShownAt || 0),
    });
    const load = async (attempt: number): Promise<void> => {
      let rawV2: string | null, rawV1: string | null;
      try {
        [rawV2, rawV1] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_V2),
          AsyncStorage.getItem(STORAGE_KEY_V1),
        ]);
      } catch {
        if (live && attempt < 2) retry = setTimeout(() => { void load(attempt + 1); }, 1500);
        return;
      }
      if (!live) return;
      if (rawV2) {
        try {
          const parsed = { ...DEFAULT, ...JSON.parse(rawV2) } as PersistedV2;
          setState(prev => {
            const merged = mergeHydrated(parsed, prev);
            stateRef.current = merged;
            return merged;
          });
        } catch { /* Malformed JSON → fall back to current state */ }
        setReady(true);
        return;
      }
      if (rawV1) {
        try {
          const v1 = JSON.parse(rawV1) as { picks?: Record<string, Mood>; lastShownAt?: number };
          const entries: Record<string, MoodEntry> = {};
          for (const [k, mood] of Object.entries(v1.picks || {})) entries[k] = { mood, at: 0 };
          const migrated: PersistedV2 = { entries, lastShownAt: v1.lastShownAt || 0 };
          dirtyRef.current = true;
          setState(prev => {
            const merged = mergeHydrated(migrated, prev);
            stateRef.current = merged;
            return merged;
          });
        } catch { /* Malformed JSON → keep current state */ }
      }
      setReady(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  // Persist after commit once hydrated so pre-hydration writes can never wipe
  // saved mood history on disk.
  useEffect(() => {
    if (!ready || !dirtyRef.current) return;
    dirtyRef.current = false;
    AsyncStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state)).catch(() => {});
  }, [ready, state]);

  // Re-check the 8-hour re-ask rule when the app returns to foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setResumeTick(n => n + 1);
    });
    return () => sub.remove();
  }, []);

  // Functional updater avoids stale-closure write races (e.g. recordPick
  // immediately followed by attachTodayVerse or markShownNow).
  const updateState = useCallback((updater: (prev: PersistedV2) => PersistedV2 | null) => {
    setState(prev => {
      const next = updater(prev);
      if (!next) return prev;
      stateRef.current = next;
      dirtyRef.current = true;
      return next;
    });
  }, []);

  // Open the daily prompt once per mount when it's due — but ONLY after the
  // user is in the app proper (onboarding done, per user). The gate sits
  // BEFORE firedRef is burned: on a first launch obDone is false while the
  // questionnaire runs, and when finish() flips it the effect re-runs (this
  // provider never remounts) and fires then. This also stops lastShownAt from
  // being persisted while the sheet would be buried under onboarding, which
  // used to suppress that day's legitimate prompt. OPEN_DELAY_MS lets the tabs
  // land — and finish their own entrance — before the sheet animates in.
  const { ready: obReady, done: obDone } = useOnboarding();
  // ...and NOT while the first-run tour is owed (per user: a brand-new user must
  // never get the mood sheet before she's been shown around). The gate sits
  // BEFORE firedRef is burned and before `lastShownAt` is persisted, so day 1's
  // legitimate prompt isn't silently consumed while the sheet is suppressed —
  // exactly the trap described above for the onboarding case. When the tour ends
  // `tourPending` flips false, this effect re-runs (the provider never remounts)
  // and the mood sheet appears then.
  // `ranThisSession` is in here on purpose: suppressing the sheet only WHILE the
  // tour is up would just chase her with it the second the tour ends. On a first
  // run she gets the tour and nothing else; the mood ritual starts from her
  // second open.
  const { ready: tourReady, pending: tourPending, active: tourActive, ranThisSession: tourRan } = useFirstRunTour();
  const tourOwed = tourReady && (tourPending || tourActive || tourRan);
  // Rolls at midnight and on foreground, so both the auto-prompt and the
  // readers below (todayMood, todayNote — the home card) flip to the new day.
  // Writers take a FRESH key at call time — the hook's tick trails midnight by 1s.
  const dayYmd = useCurrentDayYmd();

  useEffect(() => {
    if (!ready || !obReady || !obDone || !tourReady || tourOwed) return;
    if (!computeShouldShow(stateRef.current)) return;
    const cycleKey = `${dayYmd}:${stateRef.current.lastShownAt}`;
    if (firedCycleRef.current === cycleKey) return;
    const timer = setTimeout(() => {
      if (!computeShouldShow(stateRef.current)) return;
      // Burn ONLY when the timer actually fires — burning before the delay
      // meant an AppState flicker during the 1.8s window cleared the timeout
      // while leaving the cycle permanently consumed.
      firedCycleRef.current = cycleKey;
      // ONLY request. The SHEET marks `lastShownAt` when actually on screen.
      // Never downgrades a manual open that beat the timer.
      setPromptMode(p => p ?? 'auto');
    }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, obReady, obDone, tourReady, tourOwed, dayYmd, resumeTick]);

  const value = useMemo<MoodCheckInState>(() => {
    const today = dayYmd;
    const picks: Record<string, Mood> = {};
    for (const [k, e] of Object.entries(state.entries)) picks[k] = e.mood;
    const todayEntry = state.entries[today];
    return {
      ready,
      entries: state.entries,
      picks,
      todayMood: todayEntry?.mood ?? null,
      todayNote: todayEntry?.note ?? null,
      totalCheckIns: Object.keys(state.entries).length,
      promptVisible,
      promptMode,
      openPrompt: () => setPromptMode('manual'),
      closePrompt: () => setPromptMode(null),
      markShownNow: () => updateState(prev => ({ ...prev, lastShownAt: Date.now() })),
      shouldShow: () => computeShouldShow(stateRef.current),
      markShown: () => updateState(prev => ({ ...prev, lastShownAt: Date.now() })),
      recordPick: (mood, note) => {
        const key = todayKey();
        const clean = note?.trim() || undefined;
        logEvent('mood_check_in', { mood, backfill: false, hasNote: !!clean, edit: !!stateRef.current.entries[key] });
        updateState(prev => ({
          ...prev,
          entries: { ...prev.entries, [key]: { mood, note: clean, at: Date.now() } },
          lastShownAt: Date.now(),
        }));
      },
      recordPickFor: (dateKey, mood, note) => {
        const now = todayKey();
        // Guard against future dates polluting streak / month / year statistics.
        if (dateKey > now) return;
        const clean = note?.trim() || undefined;
        logEvent('mood_check_in', { mood, backfill: dateKey !== now, hasNote: !!clean, edit: !!stateRef.current.entries[dateKey] });
        updateState(prev => {
          const existing = prev.entries[dateKey];
          const sameMood = existing?.mood === mood;
          // Keep the day's paired verse and original check-in timestamp when
          // she is only adding/editing her note for the same mood, while
          // stamping `editedAt` so cloud sync prefers her latest note edit;
          // drop the old verse only when the mood itself changed.
          const nextEntry: MoodEntry = sameMood
            ? { ...existing, mood, note: clean, at: existing.at || Date.now(), editedAt: Date.now() }
            : { mood, note: clean, at: Date.now(), editedAt: Date.now() };
          return {
            ...prev,
            entries: { ...prev.entries, [dateKey]: nextEntry },
            // Only bump the "shown today" clock for an actual today write, so a
            // back-fill of a past day doesn't suppress today's own prompt.
            lastShownAt: dateKey === now ? Date.now() : prev.lastShownAt,
          };
        });
      },
      attachTodayVerse: (verse) => {
        const key = todayKey();
        updateState(prev => {
          const cur = prev.entries[key];
          if (!cur) return null;
          return { ...prev, entries: { ...prev.entries, [key]: { ...cur, verse } } };
        });
      },
      entryFor: (dateKey) => state.entries[dateKey] ?? null,
    };
  }, [state, ready, promptMode, dayYmd, updateState]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMoodCheckIn() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useMoodCheckIn must be used inside MoodCheckInProvider');
  return ctx;
}
