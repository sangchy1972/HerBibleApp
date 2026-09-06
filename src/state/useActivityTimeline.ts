import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { usePrayer } from './PrayerContext';
import { useMoodCheckIn } from './MoodCheckInContext';
import { useReadChapters } from './ReadChaptersContext';
import { usePlanCompletion } from './PlanCompletionContext';
import { useQuiz } from './QuizContext';
import { getJourneyEntries, hydrateJourney, subscribeJourney } from './journeyLog';
import { buildActivityTimeline, latestActivity, type ActivityDay, type ActivityItem } from './activityTimeline';

// One hook feeds both readers of the timeline — the Profile preview (latest
// three) and the ActivityLog screen (every day) — so they can never disagree.
export function useActivityTimeline(maxDays = 120): { days: ActivityDay[]; latest: ActivityItem[] } {
  const { records: prayers } = usePrayer();
  const { entries: moods } = useMoodCheckIn();
  const { dailyChapters, dailyCounts } = useReadChapters();
  const { records: plans } = usePlanCompletion();
  const { history } = useQuiz();
  const journey = useSyncExternalStore(subscribeJourney, getJourneyEntries);
  useEffect(() => { void hydrateJourney(); }, []);
  const days = useMemo(
    () => buildActivityTimeline({ prayers, moods, dailyChapters, dailyCounts, plans, quizDays: history.days, journey }, { maxDays }),
    [prayers, moods, dailyChapters, dailyCounts, plans, history.days, journey, maxDays],
  );
  const latest = useMemo(() => latestActivity(days, 3), [days]);
  return { days, latest };
}
