import AsyncStorage from '@react-native-async-storage/async-storage';
import { daysOpen, isThanks, type PrayerEntry } from './prayerJournal';
import { GOLD, LAV, ROSE } from '../constants/theme';

// Pure Prayer Journal milestone definitions & evaluator.
//
// Product rule (docs/handoff-prayer-journal.md): NEVER count or nag about
// still-open/unanswered prayers. Every milestone below celebrates faithfulness:
// lifting a prayer to God, testifying to an answer, or walking patiently.

export type PrayerMilestoneId =
  | 'journal.firstPrayer'
  | 'journal.prayers5'
  | 'journal.prayers20'
  | 'journal.firstAnswered'
  | 'journal.answered5'
  | 'journal.faithfulWait';

export interface PrayerMilestone {
  id: PrayerMilestoneId;
  icon: 'sunrise' | 'heart' | 'feather' | 'sun' | 'award' | 'compass';
  accent: string;
  titleKey: string;
  subtitleKey: string;
  verseRef: string;
  verseKey: string;
}

export const PRAYER_MILESTONES: readonly PrayerMilestone[] = [
  {
    id: 'journal.firstPrayer',
    icon: 'sunrise',
    accent: ROSE,
    titleKey: 'prayerMilestone.firstPrayer.title',
    subtitleKey: 'prayerMilestone.firstPrayer.sub',
    verseRef: 'Psalm 62:8',
    verseKey: 'prayerMilestone.firstPrayer.verse',
  },
  {
    id: 'journal.prayers5',
    icon: 'heart',
    accent: ROSE,
    titleKey: 'prayerMilestone.prayers5.title',
    subtitleKey: 'prayerMilestone.prayers5.sub',
    verseRef: 'Philippians 4:6',
    verseKey: 'prayerMilestone.prayers5.verse',
  },
  {
    id: 'journal.prayers20',
    icon: 'feather',
    accent: LAV,
    titleKey: 'prayerMilestone.prayers20.title',
    subtitleKey: 'prayerMilestone.prayers20.sub',
    verseRef: '1 Thessalonians 5:17',
    verseKey: 'prayerMilestone.prayers20.verse',
  },
  {
    id: 'journal.firstAnswered',
    icon: 'sun',
    accent: GOLD,
    titleKey: 'prayerMilestone.firstAnswered.title',
    subtitleKey: 'prayerMilestone.firstAnswered.sub',
    verseRef: '1 Samuel 7:12',
    verseKey: 'prayerMilestone.firstAnswered.verse',
  },
  {
    id: 'journal.answered5',
    icon: 'award',
    accent: GOLD,
    titleKey: 'prayerMilestone.answered5.title',
    subtitleKey: 'prayerMilestone.answered5.sub',
    verseRef: 'Psalm 107:1',
    verseKey: 'prayerMilestone.answered5.verse',
  },
  {
    id: 'journal.faithfulWait',
    icon: 'compass',
    accent: LAV,
    titleKey: 'prayerMilestone.faithfulWait.title',
    subtitleKey: 'prayerMilestone.faithfulWait.sub',
    verseRef: 'Isaiah 40:31',
    verseKey: 'prayerMilestone.faithfulWait.verse',
  },
];

const SEEN_KEY = 'prayerMilestones:seen:v1';

/** Pure evaluation of which personal-prayer milestones are currently earned. */
export function evaluatePrayerMilestones(prayers: readonly PrayerEntry[]): PrayerMilestoneId[] {
  const total = prayers.length;
  const answered = prayers.filter(p => p.status === 'answered');
  const hasFaithfulWait = prayers.some(p => {
    if (p.status !== 'answered' && p.status !== 'entrusted') return false;
    if (isThanks(p) || !p.resolvedAt) return false;
    return daysOpen(p, p.resolvedAt) >= 14;
  });

  const earned: PrayerMilestoneId[] = [];
  if (total >= 1) earned.push('journal.firstPrayer');
  if (total >= 5) earned.push('journal.prayers5');
  if (total >= 20) earned.push('journal.prayers20');
  if (answered.length >= 1) earned.push('journal.firstAnswered');
  if (answered.length >= 5) earned.push('journal.answered5');
  if (hasFaithfulWait) earned.push('journal.faithfulWait');
  return earned;
}

/** Returns newly earned milestones not yet recorded in `seenIds`, in display order. */
export function newlyUnlockedPrayerMilestones(
  prayers: readonly PrayerEntry[],
  seenIds: ReadonlySet<string>,
): PrayerMilestone[] {
  const earned = new Set(evaluatePrayerMilestones(prayers));
  return PRAYER_MILESTONES.filter(m => earned.has(m.id) && !seenIds.has(m.id));
}

export function milestoneById(id: PrayerMilestoneId): PrayerMilestone | undefined {
  return PRAYER_MILESTONES.find(m => m.id === id);
}

export async function loadSeenPrayerMilestones(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export async function markPrayerMilestonesSeen(ids: Iterable<string>): Promise<void> {
  try {
    const existing = await loadSeenPrayerMilestones();
    for (const id of ids) existing.add(id);
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...existing]));
  } catch { /* non-critical */ }
}
