export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 100, 365] as const;

export function isStreakMilestone(days: number): boolean {
  return (STREAK_MILESTONES as readonly number[]).includes(days);
}
