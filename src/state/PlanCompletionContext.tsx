import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
// Progress writes go through the storage guard: a full Android disk drops the
// re-fetchable caches and retries instead of losing the write silently.
import { setItemCritical } from '../services/storageBudget';
import { isSidePlanSlug } from '../constants/planSlugs';
import { logEvent, setUserProps } from '../services/firebase';
import { SOFT_ASK_PENDING_KEY } from '../services/emailProfile';
import { recordJourneyEvent } from './journeyLog';

const STORAGE_KEY = 'plan-completion:v1';

// Local calendar day — every ymd in this app is local, and achievementsEvaluator
// compares plan-finish dates against a LOCAL cutoff. `toISOString()` (UTC) put a
// plan finished at 22:00 local on the next day east of Greenwich, and one
// finished at 01:00 on the previous day west of it (review 2026-09-24).
const localYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface PlanRecord {
  completedDays: number[];      // 1-indexed days that have been Mark-Day-Complete'd
  firstStartedAt: number;       // ms timestamp of the first time any day was completed
  finishedAt?: number;          // ms timestamp once completedDays.length === total
  lastDayYmd?: string;          // local YYYY-MM-DD of the most recent day completion
                                // (absent on pre-existing records — treat as "not today")
  // Local YYYY-MM-DD each day was ACTUALLY completed, keyed by day number.
  // lastDayYmd only ever held the latest, so a user who read two days in one
  // sitting had no way to show both on the same date — and the schedule strip
  // had to fake dates as start+(N-1). Absent for days completed before this
  // field existed; callers fall back to the projection.
  dayDates?: Record<number, string>;
  /** Full rounds completed (1 on first finish; ≥ 2 after re-completing every day). */
  completions?: number;
  /** Days completed during the current repeat round after `finishedAt` is already set. */
  repeatDays?: number[];
}

type PlanRecords = Record<string, PlanRecord>;   // slug → record

interface State {
  records: PlanRecords;
  /** Storage has been read: a write before this is dropped (below), so a
   *  Complete button must wait for it. */
  hydrated: boolean;
  // True if `day` has been marked complete on `slug`.
  isDayComplete: (slug: string, day: number) => boolean;
  // Idempotent — calling twice for the same (slug, day) is a no-op. The
  // caller passes `total` (the plan's duration) so we can mark `finishedAt`
  // when the last day lands.
  markDayComplete: (slug: string, day: number, total: number) => void;
  // Mid-flight progress for a single plan.
  planProgress: (slug: string, total: number) => { completed: number; total: number; complete: boolean };
  // Slugs of plans whose every day has been completed. Used by the
  // achievements evaluator's planCount / planRecentDates / hasRepeatedPlan.
  completedPlans: string[];
  // Same as above but with the finished-at timestamps for the
  // planRecentDates achievement window.
  completedPlanFinishedDates: string[];   // local YYYY-MM-DD list, may include duplicates
  // True if any plan has been re-walked beyond its duration (deepRoots badge).
  hasRepeatedPlan: (totals: Record<string, number>) => boolean;
  // Total day-of-plan completions across all plans this lifetime.
  totalDayCompletions: number;
}

const Ctx = createContext<State | null>(null);

export function PlanCompletionProvider({ children }: { children: React.ReactNode }) {
  const [records, setRecords] = useState<PlanRecords>({});
  // Synchronous mirror so back-to-back calls in the same tick (e.g. FalseFriendsContext
  // marking both decks complete in one loop) never read stale render-captured state
  // and overwrite each other.
  const recordsRef = useRef<PlanRecords>({});
  recordsRef.current = records;

  // Guards a write from landing before the read that should have preceded it —
  // same failure this repo hit in adRevenue and guards against in QuizContext:
  // an un-hydrated markDayComplete would persist a one-plan map over the whole
  // store (and stamp a false plan-start into the journey log).
  const hydrated = useRef(false);
  const [hydratedState, setHydratedState] = useState(false);

  // Hydrate (retries transient SQLite read failures up to 2× so an error never
  // marks the store hydrated with empty {} and overwrites plan history).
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
      // Sanitised, not trusted. The reduce in `value` reads
      // `r.completedDays.length` inside a PROVIDER-level useMemo, so a single
      // record missing that array throws during render and white-screens the
      // entire app — not one screen.
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as PlanRecords;
          const clean: PlanRecords = {};
          for (const [slug, r] of Object.entries(parsed ?? {})) {
            if (!r || typeof r !== 'object') continue;
            clean[slug] = {
              ...r,
              completedDays: Array.isArray(r.completedDays) ? r.completedDays : [],
              ...(Array.isArray(r.repeatDays) ? { repeatDays: r.repeatDays } : {}),
            };
          }
          recordsRef.current = clean;
          setRecords(clean);
        } catch { /* unparseable → start empty rather than crash */ }
      }
      hydrated.current = true;
      setHydratedState(true);
    };
    void load(0);
    return () => { live = false; if (retry) clearTimeout(retry); };
  }, []);

  const persist = (next: PlanRecords) => {
    recordsRef.current = next;
    setRecords(next);
    setItemCritical(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };

  const value = useMemo<State>(() => ({
    records,
    hydrated: hydratedState,
    isDayComplete: (slug, day) => !!records[slug]?.completedDays.includes(day),
    markDayComplete: (slug, day, total) => {
      if (!hydrated.current) return;
      const curRecords = recordsRef.current;
      // "Started a new plan" = the record's birth. There is no explicit
      // start-write in this app — the Start CTA only navigates — so the first
      // completed day IS the start, and the journey stamps it here.
      const isNewPlan = !curRecords[slug];
      const current = curRecords[slug] || { completedDays: [], firstStartedAt: Date.now() };
      const ymd = localYmd(new Date());
      const isStory = isSidePlanSlug(slug);

      if (current.completedDays.includes(day)) {
        // Re-walking a previously completed study plan: track the repeat round
        // so finishing every day a second time earns `plan.deepRoots` (二刷精研).
        if (!current.finishedAt || isStory || total <= 0) return;
        const prevRepeat = Array.isArray(current.repeatDays) ? current.repeatDays : [];
        if (prevRepeat.includes(day)) return;
        const nextRepeat = [...prevRepeat, day].sort((a, b) => a - b);
        const finishedRepeat = nextRepeat.length >= total;
        const baseCompletions = current.completions ?? 1;
        const next: PlanRecord = {
          ...current,
          dayDates: { ...(current.dayDates ?? {}), [day]: ymd },
          lastDayYmd: ymd,
          completions: finishedRepeat ? baseCompletions + 1 : baseCompletions,
          repeatDays: finishedRepeat ? [] : nextRepeat,
        };
        persist({ ...curRecords, [slug]: next });
        logEvent('plan_day_complete', { slug, day, repeat: 1 });
        if (finishedRepeat) logEvent('plan_complete', { slug, total, repeat: 1 });
        return;
      }

      const completedDays = [...current.completedDays, day].sort((a, b) => a - b);
      const justFinished = completedDays.length >= total && !current.finishedAt;
      const next: PlanRecord = {
        ...current,
        dayDates: { ...(current.dayDates ?? {}), [day]: ymd },
        completedDays,
        firstStartedAt: current.firstStartedAt || Date.now(),
        finishedAt: completedDays.length >= total ? (current.finishedAt ?? Date.now()) : current.finishedAt,
        completions: completedDays.length >= total ? Math.max(1, current.completions ?? 0) : current.completions,
        lastDayYmd: ymd,
      };
      persist({ ...curRecords, [slug]: next });
      // A finished "Her Story" piece or "False Friends" deck (constants/planSlugs,
      // dev-guide §11d/§11e) is a plan for the badge counters and the Activity
      // list, and nothing else: no "Started a new plan" milestone, no email
      // soft-ask trigger, no plan analytics — their own contexts log their events.
      if (isNewPlan && !isStory) recordJourneyEvent({ id: `plan:${slug}`, kind: 'plan', at: Date.now(), slug });
      // Her FIRST plan day ever → the email soft-ask becomes eligible
      // (EmailSoftAskHost reads the flag on a later app open; spec §2).
      if (isNewPlan && !isStory && Object.keys(curRecords).every(isSidePlanSlug)) setItemCritical(SOFT_ASK_PENDING_KEY, '1').catch(() => {});
      if (!isStory) {
        logEvent('plan_day_complete', { slug, day });
        if (justFinished) logEvent('plan_complete', { slug, total });
      }
    },
    planProgress: (slug, total) => {
      const r = records[slug];
      const completed = r?.completedDays.length || 0;
      return { completed, total, complete: completed >= total };
    },
    completedPlans: Object.entries(records)
      .filter(([, r]) => !!r.finishedAt)
      .map(([slug]) => slug),
    completedPlanFinishedDates: Object.values(records)
      .filter(r => !!r.finishedAt)
      .map(r => localYmd(new Date(r.finishedAt!))),
    hasRepeatedPlan: (totals) =>
      Object.entries(records).some(([slug, r]) => {
        if ((r.completions ?? 0) >= 2) return true;
        const t = totals[slug];
        return t != null && r.completedDays.length > t;
      }),
    totalDayCompletions: Object.values(records).reduce((sum, r) => sum + r.completedDays.length, 0),
  }), [records, hydratedState]);

  // Durable analytics dimension — has the user engaged any plan (retention Q).
  useEffect(() => {
    setUserProps({ has_started_plan: Object.keys(records).some(s => !isSidePlanSlug(s)) ? 'yes' : 'no' });
  }, [records]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlanCompletion() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePlanCompletion must be used inside PlanCompletionProvider');
  return ctx;
}
