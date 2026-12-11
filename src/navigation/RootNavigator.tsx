import React, { useEffect } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import TabNavigator from './TabNavigator';
import { useOnboarding } from '../state/OnboardingContext';
import { useReminderInterstitial } from '../state/ReminderInterstitialContext';
import { setOnboardingVisible } from '../services/adFrequency';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Lazy screen factories (paired with `inlineRequires: true` in metro.config.js):
// deferring evaluation of all 44 pushed/modal screens (ScriptureMemoryScreen,
// GraceWalkScreen, PrayerFlow, FeaturedPlanDetail, BibleStoryScreen, etc.)
// until first navigation removes megabytes of JS evaluation & StyleSheet work
// from the cold-start critical path while keeping native transitions instant.
const getStreakScreen = () => require('../screens/StreakScreen').default;
const getTopicsScreen = () => require('../screens/TopicsScreen').default;
const getTopicGuideScreen = () => require('../screens/TopicGuideScreen').default;
const getLexiconEntryScreen = () => require('../screens/LexiconEntryScreen').default;
const getLexiconSearchScreen = () => require('../screens/LexiconSearchScreen').default;
const getTopicQuestionScreen = () => require('../screens/TopicQuestionScreen').default;
const getPrayerFlow = () => require('../screens/PrayerFlow').default;
const getGospelPsalmReader = () => require('../screens/GospelPsalmReader').default;
const getQuizChallengeScreen = () => require('../screens/QuizChallengeScreen').default;
const getPuzzleCollectionScreen = () => require('../screens/PuzzleCollectionScreen').default;
const getCardCollectionScreen = () => require('../screens/CardCollectionScreen').default;
const getQuizProgressScreen = () => require('../screens/QuizProgressScreen').default;
const getMoodDashboardScreen = () => require('../screens/MoodDashboardScreen').default;
const getRemoveAdsScreen = () => require('../screens/RemoveAdsScreen').default;
const getHelpCenterScreen = () => require('../screens/HelpCenterScreen').default;
const getHelpAnswerScreen = () => require('../screens/HelpAnswerScreen').default;
const getAddWidgetScreen = () => require('../screens/AddWidgetScreen').default;
const getAboutUsScreen = () => require('../screens/AboutUsScreen').default;
const getPolicyScreen = () => require('../screens/PolicyScreen').default;
const getNotificationsScreen = () => require('../screens/NotificationsScreen').default;
const getSettingsScreen = () => require('../screens/SettingsScreen').default;
const getOtherNotificationsScreen = () => require('../screens/OtherNotificationsScreen').default;
const getAchievementScreen = () => require('../screens/AchievementScreen').default;
const getReflectionsScreen = () => require('../screens/ReflectionsScreen').default;
const getPrayerJournalScreen = () => require('../screens/PrayerJournalScreen').default;
const getPastVersesScreen = () => require('../screens/PastVersesScreen').default;
const getActivityLogScreen = () => require('../screens/ActivityLogScreen').default;
const getStoryScreen = () => require('../screens/StoryScreen').default;
const getStoryArchiveScreen = () => require('../screens/StoryArchiveScreen').default;
const getBibleStoryScreen = () => require('../screens/BibleStoryScreen').default;
const getBibleStoriesHubScreen = () => require('../screens/BibleStoriesHubScreen').default;
const getFalseFriendsIndexScreen = () => require('../screens/FalseFriendsIndexScreen').default;
const getFalseFriendsCardScreen = () => require('../screens/FalseFriendsCardScreen').default;
const getFalseFriendsDoneScreen = () => require('../screens/FalseFriendsDoneScreen').default;
const getBibleReadingMapScreen = () => require('../screens/BibleReadingMapScreen').default;
const getScriptureMemoryScreen = () => require('../screens/ScriptureMemoryScreen').default;
const getGraceWalkScreen = () => require('../screens/GraceWalkScreen').default;
const getAffirmationsScreen = () => require('../screens/AffirmationsScreen').default;
const getNightSanctuaryScreen = () => require('../screens/NightSanctuaryScreen').default;
const getFeaturedPlanDetail = () => require('../screens/FeaturedPlanDetail').default;
const getPlanCategoryScreen = () => require('../screens/PlanCategoryScreen').default;
const getPlanDayWalk = () => require('../screens/PlanDayWalk').default;
const getPlanVerseRead = () => require('../screens/PlanVerseRead').default;
const getPlanDayDone = () => require('../screens/PlanDayDone').default;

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
  // topics, daily time, reminder times, notification opt-in). Loaded lazily so
  // returning users never evaluate OnboardingFlow on cold start.
  if (!done) {
    const OnboardingFlow = require('../screens/OnboardingFlow').default;
    return <OnboardingFlow onDone={finish} />;
  }

  // Returning user (day 2+), notifications still off, not yet shown today →
  // the full-screen "Follow Him" opt-in. Loaded lazily only when triggered.
  if (reminder.shouldShow) {
    const FollowHimScreen = require('../screens/FollowHimScreen').default;
    return <FollowHimScreen onDone={reminder.markShownToday} />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Tabs" component={TabNavigator} />
      <Stack.Screen name="Streak" getComponent={getStreakScreen} />
      <Stack.Screen
        name="PrayerFlow"
        getComponent={getPrayerFlow}
        // 700 → 320 — modal slide was the slowest nav action; PrayerFlow now lifts in feels-instant.
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="GospelPsalm"
        getComponent={getGospelPsalmReader}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="Quiz"
        getComponent={getQuizChallengeScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 320 }}
      />
      <Stack.Screen
        name="PuzzleCollection"
        getComponent={getPuzzleCollectionScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="CardCollection"
        getComponent={getCardCollectionScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="QuizProgress"
        getComponent={getQuizProgressScreen}
      />
      <Stack.Screen
        name="MoodDashboard"
        getComponent={getMoodDashboardScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="RemoveAds"
        getComponent={getRemoveAdsScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="HelpCenter"
        getComponent={getHelpCenterScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="HelpAnswer"
        getComponent={getHelpAnswerScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="AddWidget"
        getComponent={getAddWidgetScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="AboutUs"
        getComponent={getAboutUsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Policy"
        getComponent={getPolicyScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Settings"
        getComponent={getSettingsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Topics"
        getComponent={getTopicsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="TopicGuide"
        getComponent={getTopicGuideScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="TopicQuestion"
        getComponent={getTopicQuestionScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="LexiconEntry"
        getComponent={getLexiconEntryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="LexiconSearch"
        getComponent={getLexiconSearchScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Story"
        getComponent={getStoryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="StoryArchive"
        getComponent={getStoryArchiveScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="BibleStoriesHub"
        getComponent={getBibleStoriesHubScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="BibleStory"
        getComponent={getBibleStoryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      {/* False Friends reads as a deck (owner 2026-09-24, "some motion when
          the pages change"): the index slides in from the side, every card is
          DEALT — it rises from the bottom, and Next word replaces it with the
          next card rising the same way (animationTypeForReplace 'push'), going
          back lays it down again; the completion screen fades up. */}
      <Stack.Screen
        name="FalseFriends"
        getComponent={getFalseFriendsIndexScreen}
        options={{ animation: 'slide_from_right', animationDuration: 280 }}
      />
      <Stack.Screen
        name="FalseFriendsCard"
        getComponent={getFalseFriendsCardScreen}
        options={{ animation: 'slide_from_bottom', animationDuration: 380, animationTypeForReplace: 'push' }}
      />
      <Stack.Screen
        name="FalseFriendsDone"
        getComponent={getFalseFriendsDoneScreen}
        options={{ animation: 'fade_from_bottom', animationDuration: 360 }}
      />
      <Stack.Screen
        name="Notifications"
        getComponent={getNotificationsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="OtherNotifications"
        getComponent={getOtherNotificationsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Achievement"
        getComponent={getAchievementScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="Reflections"
        getComponent={getReflectionsScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PrayerJournal"
        getComponent={getPrayerJournalScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PastVerses"
        getComponent={getPastVersesScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="ActivityLog"
        getComponent={getActivityLogScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="FeaturedPlanDetail"
        getComponent={getFeaturedPlanDetail}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanCategory"
        getComponent={getPlanCategoryScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanDayWalk"
        getComponent={getPlanDayWalk}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanVerseRead"
        getComponent={getPlanVerseRead}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="PlanDayDone"
        getComponent={getPlanDayDone}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="BibleReadingMap"
        getComponent={getBibleReadingMapScreen}
        options={{ animation: 'slide_from_right', animationDuration: 240 }}
      />
      <Stack.Screen
        name="ScriptureMemory"
        getComponent={getScriptureMemoryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      <Stack.Screen
        name="GraceWalk"
        getComponent={getGraceWalkScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 300 }}
      />
      <Stack.Screen
        name="Affirmations"
        getComponent={getAffirmationsScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
      <Stack.Screen
        name="NightSanctuary"
        getComponent={getNightSanctuaryScreen}
        options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom', animationDuration: 280 }}
      />
    </Stack.Navigator>
  );
}
