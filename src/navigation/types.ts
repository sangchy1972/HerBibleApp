import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { CompositeScreenProps, NavigatorScreenParams } from '@react-navigation/native';

export type TabId = 'prayer' | 'bible' | 'plan' | 'profile';

export type BibleFocus = {
  bookSlug: string;
  chapter: number;
  verseStart: number;
  verseEnd: number;
};

export type TabParamList = {
  prayer: undefined;
  // `focus` is a one-shot directive: when present, the reader jumps to that
  // chapter and dims everything outside the verse range. BibleScreen consumes
  // and clears it immediately, so plain re-entries to the tab read normally.
  // `bedtime` (owner 2026-09-24): arrived from the "A Psalm before sleep"
  // card — the reader dims to the dark theme for this visit and, where the
  // edition has narration, starts it with a 15-minute sleep timer.
  // `jump` (v1.8.0): one-shot chapter jump (e.g. from 66-Book Bible Reading Map)
  // that lands cleanly on a chapter without dimming verses like `focus`.
  bible: { focus?: BibleFocus; bedtime?: boolean; jump?: { bookSlug: string; chapter: number } } | undefined;
  // `reset` is a one-shot directive (a timestamp from the caller). When
  // present, PlanScreen forces tab → 'current', scrolls the page to the
  // top, and replays its fade-in. Used by the Profile "My Plan" tile so
  // the entry always lands at the same starting point. Undefined → the
  // user just tabbed in normally; preserve their current state.
  plan: { reset?: number; tab?: 'current' | 'explore' | 'completed' } | undefined;
  profile: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  Streak: undefined;
  // `day` = day-of-cycle to render instead of today's (See Past Days replay,
  // read-only). `makeupYmd` (with `day`) = a missed slot earlier THIS week,
  // prayed for credit on that date from the home week strip.
  PrayerFlow: { kind: 'morning' | 'evening'; day?: number; makeupYmd?: string };
  GospelPsalm: { slot: 'morning' | 'evening' };
  MoodDashboard: undefined;
  // `proactive` marks the post-ad pitch (RemoveAdsPromptHost); `source` lets
  // the Premium paywall highlight the feature that sent her here.
  RemoveAds: { proactive?: boolean; source?: 'profile' | 'parallel' | 'night' | 'affirmations' | 'grace' | 'taste_expired' | 'ad_prompt' } | undefined;
  /** Daily Bible Affirmations vertical swipe feed (v2.0.0 PRD-2). */
  Affirmations: { category?: string } | undefined;
  /** Night Sanctuary — evening check-in, calming ambient audio & sleep timer (v2.0.0 PRD-3). */
  NightSanctuary: { from?: 'home' | 'plan' | 'profile' | 'bedtime_card' } | undefined;
  HelpCenter: undefined;
  HelpAnswer: { id: string };
  AddWidget: undefined;
  AboutUs: undefined;
  Policy: { id: 'terms' | 'privacy' | 'content' | 'acknowledgments' };
  Settings: undefined;
  // TouchPoints — topic pages (constants/topics.ts). `qid` is the question id
  // inside the topic's page payload.
  Topics: undefined;
  TopicGuide: { id: string };
  TopicQuestion: { id: string; qid: string };
  // Original-language lexicon (constants/lexicon.ts): a Strong's number's word
  // study with every KJV occurrence, and the key-number search.
  LexiconEntry: { id: string };
  LexiconSearch: undefined;
  Notifications: undefined;
  OtherNotifications: undefined;
  Achievement: undefined;
  /** Full-screen Bible quiz. No params: the set is whatever the ladder says,
   *  and a "replay set N" deep link would need the session logic to accept an
   *  override it does not have. */
  Quiz: undefined;
  /** Puzzle collection — every artwork the quiz has earned. */
  PuzzleCollection: undefined;
  /** Mystery cards she has drawn. Its own route, not a band on the puzzle
   *  screen: that screen stores nothing and this list is stored + filterable. */
  CardCollection: undefined;
  /** Quiz standing — every number derived, nothing stored. */
  QuizProgress: undefined;
  Reflections: undefined;
  PastVerses: undefined;
  // The prayer journal (docs/handoff-prayer-journal.md): three segments, no
  // counts; `from` is analytics only.
  PrayerJournal: { segment?: 'praying' | 'answered' | 'entrusted'; from?: 'profile' | 'flow' | 'mood' | 'deeplink' | 'home' | 'guide' } | undefined;
  ActivityLog: undefined;
  FeaturedPlanDetail: { slug: string };
  PlanCategory: { primary: string; secondary?: string; title: string };
  PlanDayWalk: { slug: string; day: number };
  // PlanDayVerses route retired — the verse_wall now renders as inline
  // pages inside PlanDayWalk (one page per verse_wall verse, per the
  // Jan 2026 redesign). Removed from the param list to prevent code
  // accidentally navigating to a dead screen.
  PlanVerseRead: { focus: BibleFocus; planSlug: string; day: number };
  PlanDayDone: { slug: string; day: number; firstOfDay?: boolean };
  /** "Her Story" reader — one story by id (dev-guide §11d). */
  Story: { id: string; src?: string };
  /** Every story that has opened on this device, newest first. */
  StoryArchive: undefined;
  /** 3-Act Immersive Bible Story micro-episode reader (Season 1 — 12 episodes). */
  BibleStory: { id: string; from?: string };
  /** Season 1 Bible Stories shelf (Women of Grace + Timeless Encounters). */
  BibleStoriesHub: undefined;
  /** The KJV False Friends deck (dev-guide §11e): the index, one card, the completion screen. */
  FalseFriends: undefined;
  /** `entry` is the card_view discriminator (addendum §A5): how she got here. */
  FalseFriendsCard: { id: string; entry?: 'sequence' | 'index' | 'cross_link' | 'related' };
  FalseFriendsDone: { deck?: 'kjv-false-friends' | 'kjv-false-friends-2' } | undefined;
  /** 66-book Bible Reading Map (v1.8.0 A1.3). */
  BibleReadingMap: undefined;
  /** 4-level Scripture Memory practice (v1.8.0 A2, upgraded with Grace Walk). */
  ScriptureMemory: { ref?: string; text?: string; source?: 'today' | 'saved' | 'bank' | 'overlay' | 'notif'; fromGraceWalk?: boolean } | undefined;
  /** Daily Grace Walk — 4-stage post-prayer interactive journey. */
  GraceWalk: { from?: 'prayer' | 'home' } | undefined;
};

export type RootStackScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;

export type TabScreenProps<T extends keyof TabParamList> = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, T>,
  NativeStackScreenProps<RootStackParamList>
>;

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
