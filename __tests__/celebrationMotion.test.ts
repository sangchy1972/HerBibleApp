import fs from 'node:fs';
import path from 'node:path';
import { isStreakMilestone, STREAK_MILESTONES } from '../src/constants/streakMilestones';

describe('Celebration & milestone motion invariants', () => {
  it('recognizes key streak milestones cleanly', () => {
    for (const d of STREAK_MILESTONES) {
      expect(isStreakMilestone(d)).toBe(true);
    }
    expect(isStreakMilestone(0)).toBe(false);
    expect(isStreakMilestone(1)).toBe(false);
    expect(isStreakMilestone(2)).toBe(false);
    expect(isStreakMilestone(5)).toBe(false);
    expect(isStreakMilestone(10)).toBe(false);
  });

  it('uses shared-value motion with zero exiting= or raw entering= across upgraded celebration files', () => {
    const files = [
      'src/components/shared/CelebrationMotion.tsx',
      'src/components/ChapterDoneCelebration.tsx',
      'src/components/story/StoryDoneSheet.tsx',
      'src/components/StreakDailyHost.tsx',
      'src/components/WeeklyProgressView.tsx',
      'src/screens/PlanDayDone.tsx',
      'src/screens/StreakScreen.tsx',
      'src/screens/ScriptureMemoryScreen.tsx',
      'src/screens/BibleReadingMapScreen.tsx',
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
        .replace(/\/\/.*$/gm, '');
      expect(src).not.toMatch(/\bexiting\s*=/);
      expect(src).not.toMatch(/\bentering\s*=/);
    }
  });

  it('never stacks MilestoneRays or competing burst rings over Lottie hero celebrations', () => {
    const allCelebrationScreens = [
      'src/screens/PrayerFlow.tsx',
      'src/screens/PlanDayDone.tsx',
      'src/screens/GospelPsalmReader.tsx',
      'src/screens/StreakScreen.tsx',
      'src/screens/ScriptureMemoryScreen.tsx',
      'src/components/WeeklyProgressView.tsx',
      'src/components/StreakDailyHost.tsx',
      'src/components/story/StoryDoneSheet.tsx',
      'src/components/ChapterDoneCelebration.tsx',
      'src/components/prayer/PrayerRitualSheet.tsx',
    ];
    for (const rel of allCelebrationScreens) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(src).not.toContain('<MilestoneRays');
    }

    // Lottie hero screens already render bespoke ray/confetti/flame motion —
    // never layer SparkBurst inside their Lottie stage.
    const lottieHeroFiles = [
      'src/screens/PrayerFlow.tsx',
      'src/screens/PlanDayDone.tsx',
      'src/screens/StreakScreen.tsx',
      'src/components/WeeklyProgressView.tsx',
      'src/components/StreakDailyHost.tsx',
      'src/components/story/StoryDoneSheet.tsx',
    ];
    for (const rel of lottieHeroFiles) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(src).not.toContain('<SparkBurst');
    }
  });

  it('positions SparkBurst out of normal flex flow in PrayerRitualSheet so it never pushes the medallion onto text', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/prayer/PrayerRitualSheet.tsx'), 'utf8');
    expect(src).toMatch(/<SparkBurst[^>]*style=\{StyleSheet\.absoluteFillObject\}/);
  });
});
