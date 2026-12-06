import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import TabNavigator from './TabNavigator';
import StreakScreen from '../screens/StreakScreen';
import TopicsScreen from '../screens/TopicsScreen';
import TopicGuideScreen from '../screens/TopicGuideScreen';
import LexiconEntryScreen from '../screens/LexiconEntryScreen';
import LexiconSearchScreen from '../screens/LexiconSearchScreen';
import TopicQuestionScreen from '../screens/TopicQuestionScreen';
import PrayerFlow from '../screens/PrayerFlow';
import GospelPsalmReader from '../screens/GospelPsalmReader';
import QuizChallengeScreen from '../screens/QuizChallengeScreen';
import PuzzleCollectionScreen from '../screens/PuzzleCollectionScreen';
import CardCollectionScreen from '../screens/CardCollectionScreen';
import QuizProgressScreen from '../screens/QuizProgressScreen';
import MoodDashboardScreen from '../screens/MoodDashboardScreen';
import RemoveAdsScreen from '../screens/RemoveAdsScreen';
import HelpCenterScreen from '../screens/HelpCenterScreen';
import HelpAnswerScreen from '../screens/HelpAnswerScreen';
import AddWidgetScreen from '../screens/AddWidgetScreen';
import AboutUsScreen from '../screens/AboutUsScreen';
import PolicyScreen from '../screens/PolicyScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import SettingsScreen from '../screens/SettingsScreen';
import OtherNotificationsScreen from '../screens/OtherNotificationsScreen';
import AchievementScreen from '../screens/AchievementScreen';
import ReflectionsScreen from '../screens/ReflectionsScreen';
import PrayerJournalScreen from '../screens/PrayerJournalScreen';
import PastVersesScreen from '../screens/PastVersesScreen';
import ActivityLogScreen from '../screens/ActivityLogScreen';
import StoryScreen from '../screens/StoryScreen';
import StoryArchiveScreen from '../screens/StoryArchiveScreen';
import BibleStoryScreen from '../screens/BibleStoryScreen';
import BibleStoriesHubScreen from '../screens/BibleStoriesHubScreen';
import FalseFriendsIndexScreen from '../screens/FalseFriendsIndexScreen';
import FalseFriendsCardScreen from '../screens/FalseFriendsCardScreen';
import FalseFriendsDoneScreen from '../screens/FalseFriendsDoneScreen';
import BibleReadingMapScreen from '../screens/BibleReadingMapScreen';
import ScriptureMemoryScreen from '../screens/ScriptureMemoryScreen';
import GraceWalkScreen from '../screens/GraceWalkScreen';
import AffirmationsScreen from '../screens/AffirmationsScreen';
import NightSanctuaryScreen from '../screens/NightSanctuaryScreen';
import FeaturedPlanDetail from '../screens/FeaturedPlanDetail';
import PlanCategoryScreen from '../screens/PlanCategoryScreen';
import PlanDayWalk from '../screens/PlanDayWalk';
// PlanDayVerses removed — verse_wall pages now live inline inside PlanDayWalk.
import PlanVerseRead from '../screens/PlanVerseRead';
import PlanDayDone from '../screens/PlanDayDone';
import FollowHimScreen from '../screens/FollowHimScreen';
import OnboardingFlow from '../screens/OnboardingFlow';
import { useOnboarding } from '../state/OnboardingContext';
import { useReminderInterstitial } from '../state/ReminderInterstitialContext';
import { setOnboardingVisible } from '../services/adFrequency';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const { ready, done, finish } = useOnboarding();
  const reminder = useReminderInterstitial();

  useEffect(() => {
    setOnboardingVisible(ready && !done);
    return () => { setOnboardingVisible(false); };
  }, [ready, done]);
  // Gate on BOTH ready flags so we never flash the main tabs and then snap
  // to the interstitial — the launch LoadingOverlay covers this window.
  if (!ready || !reminder.ready) return null;

  // First launch → the new-user questionnaire (goal, age, Bible familiarity,
  // topics, daily time, reminder times, notification opt-in). Shown once;
  // `finish` flips `done` true so we never show it again. It collects the
  // notification permission itself, so it takes priority over the returning-
  // user "Follow Him" reminder interstitial below.
  if (!done) return <OnboardingFlow onDone={finish} />;

  // Returning user (day 2+), notifications still off, not yet shown today →
  // the full-screen "Follow Him" opt-in. Only Skip/Continue dismiss it
  // (markShownToday flips shouldShow false → re-render into the tabs).
  if (reminder.shouldShow) {
    return <FollowHimScreen onDone={reminder.markShownToday} />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen name="Streak" component={StreakScreen} />
      <Stack.Screen
        name="PrayerFlow"
        component={PrayerFlow}
        // 700 → 320 — modal slide was the slowest nav action; PrayerFlow now lifts in feels-instant.
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="GospelPsalm"
        component={GospelPsalmReader}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="Quiz"
        component={QuizChallengeScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="PuzzleCollection"
        component={PuzzleCollectionScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="CardCollection"
        component={CardCollectionScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="QuizProgress"
        component={QuizProgressScreen}
      />
      <Stack.Screen
        name="MoodDashboard"
        component={MoodDashboardScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="RemoveAds"
        component={RemoveAdsScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="HelpCenter"
        component={HelpCenterScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="HelpAnswer"
        component={HelpAnswerScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="AddWidget"
        component={AddWidgetScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="AboutUs"
        component={AboutUsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Policy"
        component={PolicyScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Topics"
        component={TopicsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="TopicGuide"
        component={TopicGuideScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="TopicQuestion"
        component={TopicQuestionScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="LexiconEntry"
        component={LexiconEntryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="LexiconSearch"
        component={LexiconSearchScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Story"
        component={StoryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="StoryArchive"
        component={StoryArchiveScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="BibleStoriesHub"
        component={BibleStoriesHubScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="BibleStory"
        component={BibleStoryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      {/* False Friends reads as a deck (owner 2026-09-24, "some motion when
          the pages change"): the index slides in from the side, every card is
          DEALT — it rises from the bottom, and Next word replaces it with the
          next card rising the same way (animationTypeForReplace 'push'), going
          back lays it down again; the completion screen fades up. */}
      <Stack.Screen
        name="FalseFriends"
        component={FalseFriendsIndexScreen}
        options={{ animation: 'slide_from_right', animationDuration: 280 }}
      />
      <Stack.Screen
        name="FalseFriendsCard"
        component={FalseFriendsCardScreen}
        options={{ animation: 'slide_from_bottom', animationDuration: 380, animationTypeForReplace: 'push' }}
      />
      <Stack.Screen
        name="FalseFriendsDone"
        component={FalseFriendsDoneScreen}
        options={{ animation: 'fade_from_bottom', animationDuration: 360 }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="OtherNotifications"
        component={OtherNotificationsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Achievement"
        component={AchievementScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Reflections"
        component={ReflectionsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PrayerJournal"
        component={PrayerJournalScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PastVerses"
        component={PastVersesScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="ActivityLog"
        component={ActivityLogScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="FeaturedPlanDetail"
        component={FeaturedPlanDetail}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanCategory"
        component={PlanCategoryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanDayWalk"
        component={PlanDayWalk}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanVerseRead"
        component={PlanVerseRead}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanDayDone"
        component={PlanDayDone}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="BibleReadingMap"
        component={BibleReadingMapScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="ScriptureMemory"
        component={ScriptureMemoryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      <Stack.Screen
        name="GraceWalk"
        component={GraceWalkScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      <Stack.Screen
        name="Affirmations"
        component={AffirmationsScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="NightSanctuary"
        component={NightSanctuaryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
    </Stack.Navigator>
  );
}
