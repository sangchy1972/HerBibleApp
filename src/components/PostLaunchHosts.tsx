import React from 'react';
import AchievementUnlockSheet from './AchievementUnlockSheet';
import WeeklyRecapHost from './recap/WeeklyRecapHost';
import EmailSoftAskHost from './EmailSoftAskHost';
import LoginPromptHost from './LoginPromptHost';
import AccountSwitchHost from './AccountSwitchHost';
import MoodCheckInSheet from './MoodCheckInSheet';
import SetReminderTimeHost from './SetReminderTimeHost';
import StreakDailyHost from './StreakDailyHost';
import ResumeRitualHost from './ResumeRitualHost';
import WidgetInstallHost from './WidgetInstallHost';
import OverlayCardsPromptHost from './OverlayCardsPromptHost';
import RemoveAdsPromptHost from './RemoveAdsPromptHost';
import AudioMiniHost from './AudioMiniHost';
import FirstRunTourHost from './FirstRunTourHost';
import StreakGuideHost from './StreakGuideHost';
import PlanGuideHost from './PlanGuideHost';
import BibleGuideHost from './BibleGuideHost';
import LexiconGuideHost from './LexiconGuideHost';
import PrayerJournalGuideHost from './PrayerJournalGuideHost';
import WidgetSync from './WidgetSync';
import OverlayCardsSync from './OverlayCardsSync';

/**
 * Post-launch modal, nudge, spotlight-guide, and background-sync hosts.
 *
 * Mounted ONLY after the cold-start `LoadingOverlay` has dismissed once
 * (and stays mounted for the rest of the session, including resume replays).
 * Every host here is either gated behind `isLaunchOverlayUp()` or performs
 * non-critical background sync — deferring their JS module evaluation, React
 * tree mount, and initial AsyncStorage/effect burst out of the cold-start
 * critical path measurably accelerates Time-To-First-Frame & TTI.
 */
export default function PostLaunchHosts() {
  return (
    <>
      <AchievementUnlockSheet />
      <WeeklyRecapHost />
      <EmailSoftAskHost />
      <LoginPromptHost />
      <AccountSwitchHost />
      <MoodCheckInSheet />
      <SetReminderTimeHost />
      <StreakDailyHost />
      <ResumeRitualHost />
      <WidgetInstallHost />
      <OverlayCardsPromptHost />
      <RemoveAdsPromptHost />
      <AudioMiniHost />
      <FirstRunTourHost />
      <StreakGuideHost />
      <PlanGuideHost />
      <BibleGuideHost />
      <LexiconGuideHost />
      <PrayerJournalGuideHost />
      <WidgetSync />
      <OverlayCardsSync />
    </>
  );
}
