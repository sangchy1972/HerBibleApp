import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform, View, Text, ScrollView, TouchableOpacity, StyleSheet, LayoutChangeEvent, Dimensions, Modal, Image, ImageBackground,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import AvatarImage from '../components/shared/AvatarImage';
import Feather from '@expo/vector-icons/Feather';
import Svg, { Path, Line, Circle } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AnimatedIllustration from '../components/shared/AnimatedIllustration';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useScreenActive } from '../hooks/useScreenActive';
import Animated, {
  useSharedValue, useAnimatedStyle, withTiming, withRepeat, withDelay, withSequence, withSpring,
  interpolateColor, runOnJS, Easing, useReducedMotion, cancelAnimation,
} from 'react-native-reanimated';
import FireFlame from '../components/shared/FireFlame';
import StreakBorderAnim from '../components/shared/StreakBorderAnim';
import { HeartPopEffect, SparkBurst, usePopShake } from '../components/shared/CelebrationMotion';
import { ROSE, GOLD, BTN_RADIUS, CARD_RADIUS, LAV, TXT, TXTSUB, P, FONTS, PHOTO_CARD_BG } from '../constants/theme';
import { useAuth } from '../state/AuthContext';
import { usePrayer } from '../state/PrayerContext';
import { useActivity } from '../state/ActivityContext';
import { useFirstRunTour, measureRefInWindow } from '../state/FirstRunTourContext';
import { useDailyVerses } from '../state/DailyVersesContext';
import { displayRefFor } from '../services/dailyVersesService';
import { useTranslation } from '../state/TranslationsContext';
import { useReadChapters } from '../state/ReadChaptersContext';
import { usePlanCompletion } from '../state/PlanCompletionContext';
import { useFeaturedPlans } from '../state/FeaturedPlansContext';
import { useSavedVerses } from '../state/SavedVersesContext';
import WeekFireStrip from '../components/home/WeekFireStrip';
import MakeupPrayerSheet from '../components/home/MakeupPrayerSheet';
import { dayNumber } from '../state/backgroundPick';
import SharePromoCard from '../components/home/SharePromoCard';
import TouchPointsCard from '../components/home/TouchPointsCard';
import GospelPsalmCards from '../components/GospelPsalmCards';
import ChristmasPlansBanner from '../components/home/ChristmasPlansBanner';
import BibleStoriesHomeCard from '../components/home/BibleStoriesHomeCard';
import StoryCard from '../components/home/StoryCard';
import TodayMoodCard from '../components/home/TodayMoodCard';
import DayDetailSheet from '../components/mood/DayDetailSheet';
import { useStories } from '../state/StoriesContext';
import FalseFriendsCard from '../components/home/FalseFriendsCard';
import { useFalseFriends } from '../state/FalseFriendsContext';
import { dailyLabels } from '../constants/dailyVersesLabels';
import { localizeBookName, englishBookName, chaptersInBook } from '../constants/bibleBookNames';
import { parseReference, localizeReference } from '../services/parseReference';
import { useT } from '../i18n/useT';
import { useSheetSurface } from '../state/promptSurface';
import ShareVerseSheet from '../components/ShareVerseSheet';
import CommentsSheet from '../components/CommentsSheet';
import { dailyCount, type VerseSlot } from '../state/verseCommentsFeed';
import { hydrateCommentLikes } from '../state/verseCommentLikes';
import MyReadingPlansCard from '../components/MyReadingPlansCard';
import QuizChallengeCard from '../components/home/QuizChallengeCard';
import GraceWalkCard from '../components/home/GraceWalkCard';
import ScriptureMemoryCard from '../components/home/ScriptureMemoryCard';
import RatePromptHost from '../components/RatePromptHost';
import StreakGuideTrigger from '../components/StreakGuideTrigger';
import PlanGuideTrigger from '../components/PlanGuideTrigger';
import PrayerJournalGuideTrigger from '../components/PrayerJournalGuideTrigger';
import PrayerJournalCard from '../components/home/PrayerJournalCard';
import { usePrayerJournalGuide } from '../state/PrayerJournalGuideContext';
import { PRAYER_JOURNAL_GUIDE_REVEAL_Y } from '../state/prayerJournalGuide';
import QuizPromoHost from '../components/QuizPromoHost';
import MissedPrayerHost from '../components/MissedPrayerHost';
import BedtimePsalmHost from '../components/BedtimePsalmHost';
import { buildReadingPlansCard } from '../services/planRecommendations';
import { plansBeforeGospel, latestYmd } from '../services/homeOrder';
import { useGospelsPsalms } from '../state/GospelsPsalmsContext';
import { logEvent } from '../services/firebase';
import { useOnboarding } from '../state/OnboardingContext';
import { prayerKindAt } from '../state/prayerClock';
import { isInterstitialVisible, onInterstitialVisibility } from '../services/interstitialVisibility';
import TabSection from '../components/shared/TabSection';
import { usePrayerBackgrounds } from '../state/PrayerBackgroundsContext';
import { useUILanguage } from '../state/UILanguageContext';
import { useBadges } from '../state/BadgesContext';
import { useDisplayScale } from '../state/DisplayScaleContext';
import { localeFor } from '../i18n/locale';
import type { TabScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';

const NOTO_REG = 'Lato_400Regular';   // Noto Sans SC no longer bundled; Latin → Lato, CJK → system font
const NOTO_MED = 'Lato_400Regular';
const NOTO_BOLD = 'Lato_700Bold';

// All four action icons sized 20 (was 22, -10 % per user). The comment
// icon was previously a custom bubble-with-tail SVG that read as
// visually "tilted" because its tail anchored at bottom-left; swapped
// for a clean symmetric `message-circle` shape so the icon row reads
// as four evenly-weighted glyphs.
const ACTION_ICON_SIZE = 18;                                                    // 20 → 18 (-10 % per user); strokes +50 % (1.7→2.55) for a heavier look

function HeartIcon({ filled, color }: { filled?: boolean; color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={2.55}>
      <Path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
    </Svg>
  );
}

function CommentIcon({ color }: { color: string }) {
  // Clean speech bubble — circular body with a small, centered tail at
  // the bottom. Replaces the previous teardrop bubble whose corner-tail
  // gave the icon a tilted look in the user's screenshot.
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.55} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 5.5a2.5 2.5 0 0 1 2.5-2.5h11a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5h-4.4L9 21v-3.5H6.5A2.5 2.5 0 0 1 4 15z" />
    </Svg>
  );
}

function ShareIcon({ color }: { color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.55}>
      <Circle cx={18} cy={5} r={3} />
      <Circle cx={6} cy={12} r={3} />
      <Circle cx={18} cy={19} r={3} />
      <Line x1={8.59} y1={13.51} x2={15.42} y2={17.49} />
      <Line x1={15.41} y1={6.51} x2={8.59} y2={10.49} />
    </Svg>
  );
}

function MoreIcon({ color }: { color: string }) {
  return (
    <Svg width={ACTION_ICON_SIZE} height={ACTION_ICON_SIZE} viewBox="0 0 24 24" fill={color} stroke="none">
      <Circle cx={5} cy={12} r={2.4} />
      <Circle cx={12} cy={12} r={2.4} />
      <Circle cx={19} cy={12} r={2.4} />
    </Svg>
  );
}

// Compact bottom-sheet menu fired by the verse card's More button. Keeps a
// single entry today ("See past days") but is shaped so we can add archival /
// copy-link / report actions later without restructuring.
// Floating menu anchored to the More button. The button passes its measured
// window-space rect on tap; we position the popover so its right edge sits at
// the More button's left edge and its bottom rises just above the action row,
// so the menu visually unfolds out the left side of More.
interface MoreAnchor { x: number; y: number; w: number; h: number }
function MoreMenu({ anchor, onClose, onSeePastDays, onReadFullChapter }: {
  anchor: MoreAnchor;
  onClose: () => void;
  onSeePastDays: () => void;
  onReadFullChapter: () => void;
}) {
  const t = useT();
  const { width: screenW, height: screenH } = Dimensions.get('window');
  // Popover sits directly ABOVE the More button (right edge aligned with
  // the right edge of More), with a 10 px gap reserved for a downward
  // caret that points to the More icon. Previously it anchored to More's
  // LEFT edge, which slid the menu off into the upper-left of the card —
  // looking like it had nothing to do with More.
  const CARET_SIZE = 9;
  const GAP = 8;
  const popoverRight = Math.max(8, screenW - (anchor.x + anchor.w));
  const popoverBottom = Math.max(8, screenH - anchor.y + CARET_SIZE + GAP);
  // Caret centred on the More icon, pointing down at it.
  const caretRight = Math.max(8, screenW - (anchor.x + anchor.w / 2) - CARET_SIZE);
  const caretBottom = Math.max(8, screenH - anchor.y + GAP);
  // Shared value + watchdog, not `entering=`: this renders inside a
  // <Modal transparent>, where layout animations are unreliable on the new
  // architecture. A dropped FadeIn left an invisible menu inside a native window
  // that covers the whole app — one tap went nowhere with no visual clue why.
  const fade = useSharedValue(0);
  useEffect(() => {
    fade.value = withTiming(1, { duration: 160 });
    const wd = setTimeout(() => { fade.value = 1; }, 600);
    return () => clearTimeout(wd);
  }, [fade]);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  return (
    // box-none: the root itself must never capture. The full-screen dismiss
    // target below is a real child and stays live regardless of the animation.
    <View style={moreStyles.overlay} pointerEvents="box-none">
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      <Animated.View
        style={[moreStyles.popover, { right: popoverRight, bottom: popoverBottom }, fadeStyle]}
      >
        <TouchableOpacity onPress={onReadFullChapter} activeOpacity={0.85} style={moreStyles.row}>
          <Feather name="book-open" size={18} color={TXT} />
          <Text style={moreStyles.rowText}>{t('prayer.more.readFullChapter')}</Text>
        </TouchableOpacity>
        <View style={moreStyles.rowDivider} />
        <TouchableOpacity onPress={onSeePastDays} activeOpacity={0.85} style={moreStyles.row}>
          <Feather name="calendar" size={18} color={TXT} />
          <Text style={moreStyles.rowText}>{t('prayer.more.seePastDays')}</Text>
        </TouchableOpacity>
      </Animated.View>
      {/* Downward caret — pure CSS-triangle from transparent borders.
          Sits between the popover and the More icon so the connection is
          obvious. */}
      <Animated.View
        style={[moreStyles.caret, { right: caretRight, bottom: caretBottom }, fadeStyle]}
      />
    </View>
  );
}

const moreStyles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 100 },
  popover: {
    position: 'absolute',
    minWidth: 208,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowText: { fontSize: 15, color: TXT, fontWeight: '600' },
  rowDivider: { height: 1, marginHorizontal: 14, backgroundColor: 'rgba(30,27,46,0.06)' },
  // Downward triangle via the 4-borders-as-triangle trick. White top
  // border matches the popover's bg; left/right/bottom transparent so
  // only the top edge renders as a small downward arrow.
  caret: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 9,
    borderRightWidth: 9,
    borderTopWidth: 9,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
  },
});

function formatLikes(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
}

// Countdown formatter — never returns "0m" so the wait-state button always
// has a sensible label until the window opens.
function formatCountdown(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function VerseHeroCard({ cardRef, morning, ymd, canStart, canReplay, readyToSwitch, onSwitchTab, waitLabel, waitHint, onBegin, onOpenRef, onShare, onComment, onMore, cardLabel, verseRef, verseText, bgSource, onBgError }: {
  cardRef?: React.Ref<View>;
  morning: boolean;
  ymd: string;              // local YYYY-MM-DD — seeds the per-day social-proof counts
  canStart: boolean;        // active slot in window + not yet done
  canReplay: boolean;       // slot already done — tapping the card re-enters as redo
  readyToSwitch: boolean;   // morning done + evening already open → tap = flip tab
  onSwitchTab: () => void;
  waitLabel: string;        // copy for the gray wait-state button (countdown)
  waitHint: string;         // pop-up text shown on tapping the gray button
  onBegin: () => void;
  onOpenRef: () => void;
  onShare: () => void;
  onComment: () => void;    // opens the verse comment sheet
  onMore: (anchor: { x: number; y: number; w: number; h: number }) => void;
  cardLabel: string;
  verseRef: string;
  verseText: string;
  // CDN-backed daily photo (morning sunrise / evening moon). Falls back to
  // the bundled APK asset when manifest hasn't loaded — see
  // PrayerBackgroundsContext.imageFor for the fallback chain.
  bgSource: any;
  /** Today's photo failed to load — the backgrounds store steps to the next one. */
  onBgError?: () => void;
}) {
  const t = useT();
  const moreBtnRef = React.useRef<View>(null);
  const handleMorePress = () => {
    moreBtnRef.current?.measureInWindow((x, y, w, h) => onMore({ x, y, w, h }));
  };
  // The heart IS the Save toggle — same saved-verses store the prayer flow's
  // Save button writes, so hearting here shows "Saved" there (and vice versa),
  // persists across restarts, and is naturally per-slot (morning and evening
  // verses have different refs). The previous local boolean was cosmetic only,
  // which made the two screens disagree.
  const { verses: savedVerses, addVerse, removeVerse, hasVerse } = useSavedVerses();
  const liked = !!verseRef && hasVerse(verseRef);
  const toggleLiked = () => {
    if (!verseRef || !verseText) return;
    if (liked) {
      const existing = savedVerses.find(s => s.ref === verseRef);
      if (existing) removeVerse(existing.id);
    } else {
      addVerse(verseRef, verseText);
    }
  };
  // Soft darkening gradient sitting on top of the CDN photo. Goes from a
  // subtle wash at the top (~20%) to a heavier veil at the bottom (~55%)
  // so the verse text + action labels stay legible while the photo still
  // reads as the dominant background — matches the target moon/sunrise
  // composition. Morning/evening keep their tonal tint via tinted ends.
  // Morning veil per user: +50% transparency (alpha halved 0.20→0.10 /
  // 0.55→0.28) and the bright magenta-pink top darkened toward a blackish
  // wine-pink (123,34,85 → 68,19,47) so it reads as a subtle warm shadow,
  // not a pink wash over the photo. Evening tint unchanged.
  // Matches PrayerFlow's reading-view scrim EXACTLY (same colors + alphas +
  // gradient direction) per user, so the home card and the reading screen have
  // an identical photo veil. Morning is the new wine-red/burgundy (darker +
  // more transparent than the old magenta-pink) the user preferred.
  const colors = morning
    // Veil strength history: original 0.30/0.58 & 0.40/0.70 → halved to
    // 0.15/0.29 & 0.20/0.35 (read as "no scrim" on bright photos) → settled
    // midway per user: morning 0.22/0.44, evening 0.30/0.52. Kept in sync
    // with PrayerFlow's reading-view scrim.
    ? (['rgba(74,20,36,0.22)', 'rgba(28,8,16,0.44)'] as const)
    : (['rgba(45,22,96,0.30)', 'rgba(16,5,37,0.52)'] as const);
  const iconColor = 'rgba(255,255,255,0.92)';

  // Per-day social proof. Likes 1001 – 5000, comments 36 – 55. Different
  // salts for morning/evening so the two tabs don't show identical counts.
  // The comment range is capped at the canned-comment pool size so the sheet
  // can render EXACTLY this many rows — the count on the card and the list
  // behind it always match (user-reported 50-vs-11 mismatch).
  const likes = dailyCount(ymd, morning ? 1 : 2, 1001, 4000);
  const comments = dailyCount(ymd, morning ? 3 : 4, 36, 20);
  const heartPop = usePopShake();
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const onHeartPress = () => {
    if (!liked) {
      heartPop.triggerPop(1.38);
      setHeartBurstKey(k => k + 1);
    } else {
      heartPop.triggerPop(0.92);
    }
    toggleLiked();
  };

  // Breathing pulse on the Start CTA — only while the slot is live. Once the
  // user taps Amen and returns here, the button switches to a quiet "done"
  // state and the pulse stops.
  // Pulse 0.9 ↔ 1.0 (10 % inward breath) at 1300 ms each direction. Pulses
  // inward from rest size rather than overshooting past it, so the button
  // never grows beyond its natural footprint.
  // Pulse runs in two cases: the slot is open ("Start XXX Prayer →") OR the
  // user is ready to flip from a finished morning to evening.
  const pulseActive = canStart || readyToSwitch;
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  // Pulse range 0.92 → 1.0 (was 0.9 → 1.0) — magnitude -20 % per user, so
  // the breathing motion is gentler. Duration 1300 → 1180 (+10 % speed).
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!pulseActive || reduceMotion || !screenActive) {
      cancelAnimation(pulse);
      pulse.value = 1;
      return;
    }
    pulse.value = 0.92;
    // On Android, run 3 gentle breaths (5 half-cycles ending cleanly at 1.0)
    // instead of an infinite 60fps Fabric ShadowTree commit loop that drives
    // continuous JNI/GC & BackgroundDrawable.invalidateSelf ANRs on 2–4GB devices.
    pulse.value = withRepeat(
      withTiming(1, { duration: 1180, easing: Easing.inOut(Easing.quad) }),
      Platform.OS === 'android' ? 5 : -1,
      true,
    );
    return () => { cancelAnimation(pulse); };
  }, [pulse, pulseActive, reduceMotion, screenActive]);
  // Asymmetric breath per user — the horizontal stretch is clearly LARGER than
  // the vertical so the pill reads as squishing wider/narrower, not puffing
  // uniformly. X follows `pulse` directly (0.92 ↔ 1.0, 8 % range); Y is mapped
  // to a much smaller 0.97 ↔ 1.0 (3 % range — ~⅜ of X's magnitude). Timing +
  // easing inherited from `pulse`.
  const pulseStyle = useAnimatedStyle(() => {
    const px = pulse.value;
    const py = 0.97 + (px - 0.92) * (0.03 / 0.08);                               // maps px∈[0.92,1] → py∈[0.97,1] (vertical amplitude ≪ horizontal)
    return { transform: [{ scaleX: px }, { scaleY: py }] };
  });

  // Tapping anywhere in the wait state (gray button OR the verse area when
  // the flow is locked) pops a friendly hint that auto-fades after ~3 s.
  const [hint, setHint] = useState<string | null>(null);
  // A presented RN Modal is a native window. While one is up the coordinator must
  // not grant a nudge — RatePromptSheet / QuizPromoHost would then call
  // presentViewController: on a controller that is ALREADY presenting, and RN
  // marks the second modal as presented regardless of whether UIKit accepted it
  // (RCTModalHostViewComponentView.mm sets _isPresented before it knows the
  // outcome), after which its dismiss targets the wrong window. So every
  // transient Modal on this screen claims the surface, just as the real sheets do.
  useSheetSurface(!!hint);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (hintTimer.current) clearTimeout(hintTimer.current); }, []);
  const popHint = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHint(waitHint);
    hintTimer.current = setTimeout(() => setHint(null), 3200);
  };
  // Card tap routing:
  //   • canStart → start the flow normally
  //   • readyToSwitch → flip to the evening tab
  //   • canReplay → re-enter the (already-done) flow so the user can read
  //     meditation / prayer / closing again. PrayerFlow detects the redo
  //     via its isRedoRef and skips the celebration screens after Amen.
  //   • otherwise → pop the friendly hint
  const onCardPress = canStart ? onBegin
    : readyToSwitch ? onSwitchTab
    : canReplay ? onBegin
    : popHint;

  return (
    <View>
      {/* Anchor wrapper for the first-run tour's step 3. A plain View (not the
          ImageBackground itself, which takes neither ref nor collapsable), and
          collapsable={false} or Android folds it out of the native tree and
          measureInWindow returns zeros. */}
      <View ref={cardRef} collapsable={false}>
      <ImageBackground
        source={bgSource}
        style={styles.heroCard}
        imageStyle={styles.heroCardImage}
        resizeMode="cover"
        onError={onBgError}
      >
        {/* Darkening veil + tonal tint over the CDN photo. absoluteFill so
            it covers the full card including the action row, keeping the
            icon/label readability consistent edge to edge. */}
        <LinearGradient
          colors={colors}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFillObject}
          pointerEvents="none"
        />
        {/* Readability scrims (YouVersion-style): a pronounced transparent→
            black fade anchoring the action row at the bottom, and a MUCH
            fainter black→transparent breath at the top behind the label/ref. */}
        <LinearGradient
          colors={['rgba(0,0,0,0.14)', 'rgba(0,0,0,0)']}
          style={styles.heroScrimTop}
          pointerEvents="none"
        />
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.50)', 'rgba(0,0,0,0.75)']}
          locations={[0, 0.45, 1]}
          style={styles.heroScrimBottom}
          pointerEvents="none"
        />
        <TouchableOpacity onPress={onCardPress} activeOpacity={0.85}>
          <View style={styles.heroTop}>
            <Text style={styles.heroLabel}>{cardLabel}</Text>
            {/* Reference is its own tap target — jumps the reader to the
                exact verse range. RN's responder system gives the inner
                touchable priority for hits inside its bounds, so the
                outer card press still fires for taps elsewhere. */}
            <TouchableOpacity
              onPress={onOpenRef}
              activeOpacity={0.7}
              hitSlop={8}
              style={styles.heroRefBtn}
            >
              <Text style={styles.heroRef}>{verseRef}</Text>
              <Feather
                name="chevron-right"
                size={18}
                color="rgba(255,255,255,0.70)"
                style={styles.heroRefChev}
              />
            </TouchableOpacity>
          </View>
          <View style={styles.heroBody}>
            <ComfortHeroVerseText text={verseText} />
          </View>
        </TouchableOpacity>
        <View style={styles.heroActions}>
          <TouchableOpacity style={styles.actionBtn} onPress={onHeartPress}>
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <HeartPopEffect triggerKey={heartBurstKey} color="#FFB3CC" secondaryColor={GOLD} size={62} />
              <Animated.View style={heartPop.animatedStyle} pointerEvents="none">
                <HeartIcon filled={liked} color={liked ? '#FFB3CC' : iconColor} />
              </Animated.View>
            </View>
            <Text style={[styles.actionLabel, { color: liked ? '#FFB3CC' : iconColor }]}>{formatLikes(likes + (liked ? 1 : 0))}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={onComment}>
            <CommentIcon color={iconColor} />
            <Text style={[styles.actionLabel, { color: iconColor }]}>{comments}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={onShare}>
            <ShareIcon color={iconColor} />
            <Text style={[styles.actionLabel, { color: iconColor }]}>{t('prayer.action.share')}</Text>
          </TouchableOpacity>
          <TouchableOpacity ref={moreBtnRef} style={styles.actionBtn} onPress={handleMorePress}>
            <MoreIcon color={iconColor} />
            <Text style={[styles.actionLabel, { color: iconColor }]}>{t('prayer.action.more')}</Text>
          </TouchableOpacity>
        </View>
      </ImageBackground>
      </View>

      {canStart ? (
        // The breathing pulse lives on a DECORATIVE layer behind the button, not
        // on a wrapper around it: an infinite Reanimated-owned wrapper never
        // hands the subtree back to RN, so this CTA's native hit region froze at
        // attach-time position (the verse hero above it grows async and pushes
        // it down) and the 0.92 scaleX also shrank the target ~8 % mid-breath.
        // Now the touchable owns plain layout + hit-testing; only the pill's
        // fill animates.
        <View style={styles.ctaWrap}>
          <Animated.View
            style={[styles.ctaPulseBg, pulseStyle, { backgroundColor: morning ? ROSE : LAV }]}
            pointerEvents="none"
          />
          <TouchableOpacity onPress={onBegin} activeOpacity={0.9} style={styles.ctaHit}>
            <Text style={styles.startBtnText}>
              {t(morning ? 'prayer.startMorning' : 'prayer.startNight')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : readyToSwitch ? (
        // Morning is done and night has opened — same active styling as the
        // Start CTA (LAV to telegraph "evening"), tinted toward the
        // destination tab. Tap flips to evening rather than popping a hint.
        <View style={styles.ctaWrap}>
          <Animated.View
            style={[styles.ctaPulseBg, pulseStyle, { backgroundColor: morning ? LAV : ROSE }]}
            pointerEvents="none"
          />
          <TouchableOpacity onPress={onSwitchTab} activeOpacity={0.9} style={styles.ctaHit}>
            <Text style={styles.startBtnText}>{waitLabel}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        // Wait state — slot is either before its window or already done.
        // Tinted with the active accent at low opacity so it still reads as
        // "this is your prayer button, just not active right now". Tap pops
        // the hint that explains when it'll open.
        <TouchableOpacity onPress={popHint} activeOpacity={0.85} style={[styles.waitBtn, { backgroundColor: `${morning ? ROSE : LAV}1F` }]}>
          <Text style={[styles.waitBtnText, { color: morning ? ROSE : LAV }]}>{waitLabel}</Text>
        </TouchableOpacity>
      )}

      {/* Wait-state hint — conditionally mounted (dev-guide §2 rules 1 & 5)
          so switching apps mid-dismiss can never strand an iOS Modal window. */}
      {!!hint && (
        <Modal
          visible
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setHint(null)}
        >
          <TouchableOpacity
            style={styles.hintOverlay}
            activeOpacity={1}
            onPress={() => setHint(null)}
          >
            <View style={styles.hintCard} pointerEvents="none">
              <Text style={styles.hintText}>{hint}</Text>
            </View>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

export default function PrayerScreen({ navigation }: TabScreenProps<'prayer'>) {
  tallyRender('PrayerScreen');
  // Scroll-to-top ONLY on a real tab-bar press — NOT on every focus. Returning
  // from a pushed screen (a plan detail, Streak, Gospel & Psalm) re-focuses
  // this tab WITHOUT a tab press, so the previous scroll offset is preserved
  // and the user lands right where they left — a real "back" feel (per user).
  // (The per-section <TabSection> entrance still replays on every focus.)
  const mainScrollRef = useRef<ScrollView>(null);
  const resetScrollOnFocus = useRef(false);
  useEffect(() => {
    const unsub = navigation.addListener('tabPress', () => {
      // Tapping the tab we're ALREADY on scrolls home right away (owner
      // 2026-08-21 — covers the double-tap too, since each press lands here).
      // It must NOT arm the flag: no focus event follows when already
      // focused, so the stale flag would sit until a later back-return from
      // a pushed screen and wrongly eat her preserved offset there.
      if (navigation.isFocused()) {
        mainScrollRef.current?.scrollTo({ y: 0, animated: true });
      } else {
        resetScrollOnFocus.current = true;
      }
    });
    return unsub;
  }, [navigation]);
  useFocusEffect(useCallback(() => {
    if (resetScrollOnFocus.current) {
      resetScrollOnFocus.current = false;
      mainScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    return undefined;
  }, []));
  const t = useT();
  const insets = useSafeAreaInsets();
  // The header chip and the StreakScreen it routes to must show the same
  // metric. StreakScreen displays `totalComplete` (lifetime count of days
  // where BOTH prayers were finished) under the "DAY STREAK" label, so the
  // header has to read from the same source. Using `currentStreak` (the
  // active consecutive run) here was the cause of "header shows 0, tap
  // shows 4" — the user has 4 lifetime complete days but no active streak.
  const { morning, setMorning, mDone, eDone, wasCompleteOn, totalComplete } = usePrayer();
  // Warm the badge-art cache from the home screen — the earliest point in the
  // app, so the CDN images are on disk well before the first badge is awarded
  // (e.g. prayer.first on the first Amen). Idempotent + once-per-launch.
  const { prefetchAll: prefetchBadges } = useBadges();
  useEffect(() => { prefetchBadges(); }, [prefetchBadges]);
  const prayerBg = usePrayerBackgrounds();
  const { markToday } = useActivity();
  const { current: translation } = useTranslation();
  // Same source of truth as ProfileScreen: header avatar must mirror the
  // Profile tab's avatar exactly. Logged in → first initial; logged out → "H".
  const { user } = useAuth();
  const initials = user?.name?.trim().slice(0, 1).toUpperCase() || 'H';
  const { getVerse, todayDay } = useDailyVerses();
  // "Her Story" (dev-guide §11d): the card sits directly under the verse hero.
  const { current: currentStory, ready: storiesReady } = useStories();
  // False Friends (dev-guide §11e): English-only content, so the card shows in
  // the English UI (checked at render, below the language hook); the remote
  // flag is the kill switch.
  const { enabled: falseFriendsOn } = useFalseFriends();
  const { read: readChapterSet } = useReadChapters();
  // Plans In Progress — up to 2 active reading plans, sorted by most-recent
  // day-completion timestamp (we approximate via `firstStartedAt` since the
  // record doesn't track per-day timestamps). PlanCompletion exposes only
  // `records`; the "in progress" derivation is local: any plan with at
  // least one day completed but no `finishedAt` is active.
  const { records: planRecords } = usePlanCompletion();
  const { summary: planSummaries } = useFeaturedPlans();
  const { answers: obAnswers, consumeFirstPrayer } = useOnboarding();
  // Share + More overlays live at the screen root so their absolute-fill
  // overlays are sized to the screen, not to the verse-card section. Render-
  // ing them inside VerseHeroCard sized them to the card and the share sheet
  // ended up anchored a few hundred px above the bottom edge.
  const [showShare, setShowShare] = useState(false);
  // Make-up sheet for a PAST day of this week (tapped on the week strip):
  // the date whose missed prayer she may still pray for credit.
  const [makeupYmd, setMakeupYmd] = useState<string | null>(null);
  // Today's mood detail (review / edit) — opened from TodayMoodCard.
  const [moodDetailOpen, setMoodDetailOpen] = useState(false);
  // Comment sheet context, captured AT TAP TIME so the feed the sheet renders
  // is frozen — a midnight rollover (or tab flip) while it's open can't
  // re-roll the thread under the user.
  const [commentsCtx, setCommentsCtx] = useState<{ ymd: string; slot: VerseSlot; count: number } | null>(null);
  const [moreAnchor, setMoreAnchor] = useState<MoreAnchor | null>(null);
  // These two are Modals as well — same reason as VerseHeroCard's hint above.
  // (share and comments already claim the surface from inside their own sheets.)
  useSheetSurface(makeupYmd != null || moreAnchor != null);
  // Warm the persisted comment-likes cache long before the first tap.
  useEffect(() => { hydrateCommentLikes(); }, []);
  const { lang } = useUILanguage();
  const labels = dailyLabels(lang);
  const segment: 'morning' | 'evening' = morning ? 'morning' : 'evening';
  // Daily verse for the active segment. Bundled fallback guarantees a value
  // for the first 3 days even with no network.
  const dailyVerse = getVerse(todayDay, segment);
  // Continue Reading card mirrors whatever the bible reader has persisted as
  // last-read. Default = Genesis 1, matching BibleScreen's fresh-install
  // baseline. Refreshed on every Prayer-tab focus so changes made in the
  // reader (drawer / search / saved-verse jump) propagate back here.
  const [lastRead, setLastRead] = useState<{ bookSlug: string; chapter: number }>({ bookSlug: 'genesis', chapter: 1 });
  useFocusEffect(
    React.useCallback(() => {
      let alive = true;
      AsyncStorage.getItem('bible:last-read').then(raw => {
        if (!alive || !raw) return;
        try {
          const v = JSON.parse(raw);
          if (v && typeof v.bookSlug === 'string' && typeof v.chapter === 'number') {
            setLastRead({ bookSlug: v.bookSlug, chapter: v.chapter });
          }
        } catch {}
      }).catch(() => {});
      return () => { alive = false; };
    }, []),
  );
  const continueBookName = localizeBookName(translation.code, lastRead.bookSlug, englishBookName(lastRead.bookSlug));
  const continueTotalChapters = chaptersInBook(lastRead.bookSlug);
  // % of the current book's chapters the user has actually opened. The set
  // is stored as "slug:chapter" strings, so a slug-prefix scan is enough.
  const continueBookReadCount = useMemo(() => {
    let count = 0;
    const prefix = `${lastRead.bookSlug}:`;
    for (const k of readChapterSet) if (k.startsWith(prefix)) count++;
    return count;
  }, [readChapterSet, lastRead.bookSlug]);
  // Guard divide-by-zero: a stored bookSlug with no chapter count (unknown book)
  // would make this NaN → `width: "NaN%"` on the progress bar.
  const continuePct = continueTotalChapters > 0
    ? Math.min(100, Math.round((continueBookReadCount / continueTotalChapters) * 100))
    : 0;
  // Pct widget can collapse the visual to 0 % which looks broken; clamp the
  // bar to a thin minimum so users see SOME fill before they've read much.
  const continuePctWidth = Math.max(continuePct, 4);
  useEffect(() => { markToday(); }, [markToday]);

  // The daily mood check-in is now a global bottom sheet that self-triggers from
  // MoodCheckInProvider (once/day). No per-screen navigation trigger needed.
  // `pct` is INVISIBLE (no on-screen readout) but stays as the
  // streak-celebration trigger:
  // both prayers done ⇔ 100 ⇔ the streak day completes. Counting unchanged.
  const pct = (mDone ? 50 : 0) + (eDone ? 50 : 0);

  // Tick once per minute ONLY while Home is visible and foregrounded so the
  // permanently-mounted 2,200-line screen never re-renders off-screen. Re-sync
  // immediately whenever the user returns to Home.
  const screenActive = useScreenActive();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!screenActive) return undefined;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, [screenActive]);
  const today = now;
  const dateStr = today.toLocaleDateString(localeFor(lang), { weekday: 'long', month: 'short', day: 'numeric' });

  // ── Home models ───────────────────────────────────────────────────────────
  const todayYmdStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // "My Reading Plans" card model — active plans (top-3 by progress) +
  // personalized suggestions from the onboarding answers. Pure + memoized;
  // see services/planRecommendations.ts for the scoring model.
  const readingPlansModel = useMemo(
    () => buildReadingPlansCard({ records: planRecords, summaries: planSummaries, answers: obAnswers, todayYmd: todayYmdStr }),
    [planRecords, planSummaries, obAnswers, todayYmdStr],
  );
  // Section order: plans above Gospel & Psalm when they are what she reads
  // (services/homeOrder). Both signals are local YMDs, so a day of reading
  // either one can flip the order — at most once per day, never mid-scroll.
  const gp = useGospelsPsalms();
  const plansFirst = useMemo(() => plansBeforeGospel({
    latestPlanYmd: readingPlansModel.active.length ? latestYmd(readingPlansModel.active.map(a => a.lastDayYmd)) ?? '' : null,
    latestGospelYmd: latestYmd([gp.morning.lastDoneYmd, gp.evening.lastDoneYmd]),
    gospelTouched: gp.round > 1 || gp.morning.day > 1 || gp.evening.day > 1 || gp.morning.complete || gp.evening.complete
      || gp.morning.lastDoneYmd != null || gp.evening.lastDoneYmd != null,
  }), [readingPlansModel, gp.round, gp.morning.day, gp.morning.complete, gp.morning.lastDoneYmd, gp.evening.day, gp.evening.complete, gp.evening.lastDoneYmd]);

  // ── Slot rules ───────────────────────────────────────────────────────────
  // Morning prayer is open from 00:00 (owner 2026-09-13 — it used to wait for
  // 06:00, which left the card dead until dawn with only a "see past days"
  // detour) and stays startable all day. Evening opens at 18:00. The active
  // slot can only enter the flow inside its window AND if it's not already
  // done; otherwise the button shows a wait-state (countdown / done) with a
  // hint on tap.
  const hr = now.getHours();
  const slotDone = morning ? mDone : eDone;
  const inWindow = morning || hr >= 18;
  const canStart = !slotDone && inWindow;

  // Compute the wait-state label and the hint that pops on tap. Only used
  // when canStart === false; otherwise the button is the active "Start" CTA.
  // readyToSwitch is the special case where the morning slot is complete AND
  // the OTHER slot has already opened — the button still pulses, and tapping
  // flips to that slot rather than popping a hint (morning→evening when night
  // opens; evening→morning when morning is still pending).
  let waitLabel = '';
  let waitHint = '';
  let readyToSwitch = false;
  if (!canStart) {
    if (morning) {
      // Morning is always in window, so a non-startable morning is a DONE one.
      const ms = (() => {
        const target = new Date(now); target.setHours(18, 0, 0, 0);
        return target.getTime() - now.getTime();
      })();
      if (ms > 0) {
        waitLabel = t('prayer.wait.nightCountdown', { countdown: formatCountdown(ms) });
        waitHint = t('prayer.hint.morningSetForDay');
      } else if (!eDone) {
        // Past 18:00, evening still pending → hand off to the evening tab.
        readyToSwitch = true;
        waitLabel = t('prayer.wait.nightReady');
      } else {
        waitLabel = t('prayer.wait.beautifulWork');
        waitHint = t('prayer.hint.bothDoneMorning');
      }
    } else {
      if (slotDone) {
        if (mDone) {
          // BOTH slots done → the real 100 % celebration.
          waitLabel = t('prayer.wait.beautifulWork');
          waitHint = t('prayer.hint.tomorrowMorning');
        } else {
          // Evening done but morning still pending — surface morning as the
          // actionable slot: tapping the button/card flips straight to the
          // morning card (reuses readyToSwitch), no hint pop-up (per user).
          readyToSwitch = true;
          waitLabel = t('prayer.wait.morningAwaits');
        }
      } else {
        // Before 18:00 → countdown to today's 18:00.
        const target = new Date(now); target.setHours(18, 0, 0, 0);
        waitLabel = t('prayer.wait.nightCountdown', { countdown: formatCountdown(target.getTime() - now.getTime()) });
        waitHint = t('prayer.hint.nightOpens');
      }
    }
  }
  const greeting = hr < 5 ? t('prayer.greeting.eveningCap')
    : hr < 12 ? t('prayer.greeting.morningCap')
    : hr < 18 ? t('prayer.greeting.afternoonCap')
    : t('prayer.greeting.eveningCap');

  const prevPctRef = useRef(pct);

  // Celebration choreography — fly a sparkle from the week strip to the
  // streak badge, then punch the streak number with a delayed +1. Each piece
  // has its own shared value so they can be sequenced precisely.
  const starOpacity = useSharedValue(0);
  const starProgress = useSharedValue(0);   // 0 → 1, position interpolation
  const streakScale = useSharedValue(1);
  const [displayedStreak, setDisplayedStreak] = useState(totalComplete);
  // Window-space anchors captured when the celebration kicks off so the star
  // flies from the week strip to the streak badge regardless of layout.
  const barAnchorRef = useRef({ x: 0, y: 0 });
  const streakAnchorRef = useRef({ x: 0, y: 0 });
  const weekStripRef = useRef<View>(null);
  const streakRef = useRef<View>(null);
  const [starOverlayVisible, setStarOverlayVisible] = useState(false);

  // ── First-run home tour ───────────────────────────────────────────────────
  // This screen owns the three anchors and measures them; <FirstRunTourHost>
  // (mounted at app root, so it covers the tab bar too) draws the overlay.
  const tour = useFirstRunTour();
  const streakChipRef = useRef<View>(null);
  const heroRef = useRef<View>(null);
  const isFocused = useIsFocused();

  // ── Prayer-journal guide (dev-guide §7) ───────────────────────────────────
  // This screen owns the "My Prayers" card: it registers the card's measurer
  // and the scroll-into-view; <PrayerJournalGuideHost> (app root) draws the
  // overlay and <PrayerJournalGuideTrigger> below holds the coordinator slot.
  const journalGuide = usePrayerJournalGuide();
  const journalCardRef = useRef<View>(null);
  // Current scroll offset — the reveal turns a window-space delta into an
  // absolute scrollTo target.
  const scrollYRef = useRef(0);
  useEffect(() => {
    journalGuide.registerCardMeasurer(journalCardRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setRevealJournalCard = journalGuide.setRevealCardHandler;
  useEffect(() => {
    // Park the card's top edge at REVEAL_Y — and CONFIRM it got there (the
    // PlanScreen revealMood rule, dev-guide §7): each pass measures fresh
    // reality, scrolls the remaining delta, waits for the animated scroll to
    // land, and only returns once the card sits in the band. A clamp at the
    // top (the card already higher than the band can hold) ends the loop
    // after one scroll instead of pushing at the ceiling eight times.
    setRevealJournalCard(async () => {
      for (let i = 0; i < 8; i += 1) {
        const y = await new Promise<number | null>(res => {
          const node = journalCardRef.current;
          if (!node) { res(null); return; }
          let fired = false;
          const cap = setTimeout(() => { if (!fired) res(null); }, 250);
          node.measureInWindow((_x, yy, _w, h) => {
            fired = true;
            clearTimeout(cap);
            res(h > 0 ? yy : null);
          });
        });
        if (y == null) { await new Promise(r => setTimeout(r, 250)); continue; }   // not mounted yet
        const delta = y - PRAYER_JOURNAL_GUIDE_REVEAL_Y;
        if (Math.abs(delta) <= 8) return;                    // settled in the band — done
        const target = Math.max(0, scrollYRef.current + delta);
        mainScrollRef.current?.scrollTo({ y: target, animated: true });
        await new Promise(r => setTimeout(r, 420));          // let the scroll land before re-checking
        if (target === 0 && delta < 0) return;               // at the ceiling — the coach takes it from here
      }
    });
  }, [setRevealJournalCard]);

  // Hand the tour's final CTA a way into the prayer flow. Registered as a ref so
  // the host — which lives above this screen — can fire it without prop-drilling.
  const setStartPrayer = tour.setStartPrayerHandler;
  useEffect(() => {
    setStartPrayer(() => navigation.navigate('PrayerFlow', { kind: morning ? 'morning' : 'evening' }));
  }, [setStartPrayer, navigation, morning]);

  // Straight from the questionnaire into her first prayer (owner 2026-10-02:
  // 53 % of new users skipped the home tour that used to come first). The
  // flow is a modal route, so the tour and the morning sheet wait on the
  // surface gate until she is back here. 400 ms lets the freshly mounted tab
  // tree settle before the route presents; the timer is not cleared on
  // purpose — the flag is spent, so a lost timer would lose the prayer.
  useEffect(() => {
    if (!isFocused || !consumeFirstPrayer()) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let offVis: (() => void) | null = null;
    const go = () => {
      if (cancelled) return;
      try { navigation.navigate('PrayerFlow', { kind: prayerKindAt() }); } catch { /* navigator gone */ }
    };
    // The install's first ad may still be on screen from the questionnaire's
    // end: a modal route must not present under it (dev-guide §5, iOS rule V).
    if (isInterstitialVisible()) {
      offVis = onInterstitialVisibility(up => {
        if (!up) {
          if (offVis) { offVis(); offVis = null; }
          timer = setTimeout(go, 500);
        }
      });
    } else {
      timer = setTimeout(go, 400);
    }
    return () => {
      cancelled = true;
      if (offVis) offVis();
      if (timer) clearTimeout(timer);
    };
  }, [isFocused, consumeFirstPrayer, navigation]);

  // Measure once, 700 ms after we're focused and owed a tour. The delay matters:
  // TabSection's entrance animation settles at delay + 220 + 80 (≤330 ms) and a
  // Reanimated-owned view can report stale native coords while it's mid-flight,
  // so measuring early returns rects that are up to 18 px off. It also gives the
  // CDN hero photo a head start, so step 3 doesn't spotlight an empty card.
  const tourPending = tour.pending;
  const tourStart = tour.start;
  const tourAbort = tour.abort;
  const tourSetAnchor = tour.setAnchor;
  // Live re-measurers — the host calls these at EVERY step (and normalizes
  // against its own window position), so the spotlight tracks the current
  // layout instead of a launch-time snapshot. Same P-gutter trim as below.
  const tourRegisterMeasurer = tour.registerAnchorMeasurer;
  useEffect(() => {
    tourRegisterMeasurer('streak', () => measureRefInWindow(streakChipRef));
    tourRegisterMeasurer('verse', () => measureRefInWindow(heroRef));
  }, [tourRegisterMeasurer]);
  useEffect(() => {
    if (!tourPending || !isFocused) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      const pending = { streak: true, verse: true };
      let got = 0;
      const land = (id: 'streak' | 'verse', r: { x: number; y: number; w: number; h: number } | null) => {
        if (cancelled || !pending[id]) return;
        pending[id] = false;
        if (r && r.w > 0 && r.h > 0) { tourSetAnchor(id, r); got += 1; }
      };
      const settle = () => {
        if (cancelled) return;
        if (got > 0) tourStart(); else tourAbort();   // nothing measurable → retry next cold start
      };
      streakChipRef.current?.measureInWindow((x, y, w, h) => land('streak', { x, y, w, h }));
      heroRef.current?.measureInWindow((x, y, w, h) => land('verse', { x, y, w, h }));
      // measureInWindow's callback can silently never fire on a collapsed view,
      // so don't wait on it — settle on a timer either way.
      setTimeout(settle, 400);
    }, 700);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [tourPending, isFocused, tourSetAnchor, tourStart, tourAbort]);
  const [streakBurstKey, setStreakBurstKey] = useState(0);

  // Star position interpolates along a sweeping quadratic Bezier arc between
  // the week strip and the streak badge, spinning & shrinking into impact.
  const starStyle = useAnimatedStyle(() => {
    const t = starProgress.value;
    const x0 = barAnchorRef.current.x;
    const y0 = barAnchorRef.current.y;
    const x2 = streakAnchorRef.current.x;
    const y2 = streakAnchorRef.current.y;
    const cx = (x0 + x2) / 2 + 56;
    const cy = Math.min(y0, y2) - 42;
    const inv = 1 - t;
    const x = inv * inv * x0 + 2 * inv * t * cx + t * t * x2;
    const y = inv * inv * y0 + 2 * inv * t * cy + t * t * y2;
    return {
      opacity: starOpacity.value,
      transform: [
        { translateX: x - 14 },
        { translateY: y - 14 },
        { scale: 1 + (1 - t) * 0.55 },
        { rotate: `${t * 240}deg` },
      ],
    };
  });

  // The overlay is pointerEvents-none (can't block touches even if stuck),
  // but a watchdog still guarantees it never LOOKS stuck: any path that
  // fails to reach a normal hide (cancelled animation, dropped callback)
  // gets force-hidden shortly after the nominal choreography ends.
  const starWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideStarOverlay = useCallback(() => {
    if (starWatchdogRef.current) { clearTimeout(starWatchdogRef.current); starWatchdogRef.current = null; }
    setStarOverlayVisible(false);
  }, []);
  useEffect(() => () => { if (starWatchdogRef.current) clearTimeout(starWatchdogRef.current); }, []);

  const playStreakPunch = useCallback(() => {
    setStreakBurstKey(k => k + 1);
    streakScale.value = withSequence(
      withSpring(2.1, { damping: 7, stiffness: 320 }),
      withDelay(180, withSpring(1, { damping: 11, stiffness: 220 })),
    );
    setTimeout(() => setDisplayedStreak(totalComplete), 180);
    setTimeout(hideStarOverlay, 900);
  }, [totalComplete, streakScale, hideStarOverlay]);

  const playCelebration = useCallback(() => {
    // 1. Re-measure both anchors right before the star fires so we hand the
    //    interpolation accurate positions even if the screen has scrolled.
    //    Origin = the week strip's center.
    weekStripRef.current?.measureInWindow((x, y, w, h) => {
      barAnchorRef.current = { x: x + w / 2, y: y + h / 2 };
    });
    streakRef.current?.measureInWindow((x, y, w, h) => {
      streakAnchorRef.current = { x: x + w / 2, y: y + h / 2 };
    });
    // 2. Reveal the star, fly it, fade it out, then punch the streak.
    setStarOverlayVisible(true);
    // Failsafe: nominal chain is 500+600+900 ≈ 2s; force-hide at 4s no
    // matter which link broke (a re-armed run replaces the timer).
    if (starWatchdogRef.current) clearTimeout(starWatchdogRef.current);
    starWatchdogRef.current = setTimeout(() => setStarOverlayVisible(false), 4000);
    starProgress.value = 0;
    starOpacity.value = 0;
    setTimeout(() => {
      starOpacity.value = withTiming(1, { duration: 120 });
      starProgress.value = withTiming(1, { duration: 600, easing: Easing.in(Easing.cubic) }, (finished) => {
        starOpacity.value = withTiming(0, { duration: 120 });
        // Cancelled mid-flight (a competing celebration or a day reset) →
        // hide instead of the old dead-end `return` that stranded the star.
        if (finished) runOnJS(playStreakPunch)();
        else runOnJS(hideStarOverlay)();
      });
    }, 500);
  }, [starProgress, starOpacity, playStreakPunch, hideStarOverlay]);

  // Streak celebration trigger — fires once when pct crosses to 100 (both
  // prayers done) while this tab is focused. The 1200ms delay is a settled
  // beat before the star launches (tuned by feel; kept through the rhythm-bar
  // removal 2026-08-22 — retune only if the owner asks). If the
  // user leaves the tab inside that window, the pending launch is cancelled
  // AND prevPctRef is rolled back so the next focus re-arms it — otherwise
  // the star (and the displayedStreak +1 punch it drives) would be lost.
  const celebrationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useFocusEffect(useCallback(() => {
    if (pct !== prevPctRef.current) {
      const crossedTo100 = pct === 100 && prevPctRef.current < 100;
      prevPctRef.current = pct;
      if (crossedTo100) {
        if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = setTimeout(() => {
          celebrationTimerRef.current = null;
          playCelebration();
        }, 1200);
      }
    }
    return () => {
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = null;
        prevPctRef.current = 0;   // didn't play — re-arm for the next focus
      }
    };
  }, [pct, playCelebration]));

  // Sync `displayedStreak` to the source-of-truth `totalComplete` on every
  // change, EXCEPT when the change is exactly the +1 increment that an
  // incoming celebration is going to animate. Two cases this gets right
  // that the previous `pct !== 100` guard got wrong:
  //   • Cold start with pct already at 100. Old code skipped the sync, so
  //     the header read "0" forever; here `prev` was the freshly-mounted 0
  //     and `totalComplete` is the hydrated value, so the +1 check fails
  //     and we sync immediately.
  //   • Day rollover, totals reset, etc. → not +1 from non-zero, sync.
  // Only the genuine N → N+1 transition is held back, so the celebration
  // can punch from N up to N+1 inside `playStreakPunch`.
  const prevTotalCompleteRef = useRef(totalComplete);
  useEffect(() => {
    const prev = prevTotalCompleteRef.current;
    prevTotalCompleteRef.current = totalComplete;
    const isCelebrationIncrement = totalComplete === prev + 1 && prev > 0;
    if (!isCelebrationIncrement) {
      setDisplayedStreak(totalComplete);
    }
  }, [totalComplete]);

  const streakNumStyle = useAnimatedStyle(() => ({
    transform: [{ scale: streakScale.value }],
  }));

  // Toggle slide animation
  const progress = useSharedValue(morning ? 0 : 1);
  const toggleWidth = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(morning ? 0 : 1, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [morning, progress]);
  const indicatorStyle = useAnimatedStyle(() => {
    // Chip sits INSIDE the container's 2 px padding (top/bottom/left: 2),
    // so its usable width is `outerWidth − padding*2 (= 4 px) − border*2
    // (= 2 px)` split in half. The previous `(w / 2) + 1` math assumed
    // the chip was outside the border, which made the Evening half
    // overshoot the right edge by ~4 px (visible in user screenshot).
    const w = Math.max(0, (toggleWidth.value - 6) / 2);
    return {
      width: w,
      transform: [{ translateX: progress.value * w }],
      // SOLID fill — matches PlanScreen's Current/Explore/Completed segmented
      // control (filled pill + white text), per user "make it identical". Keeps
      // morning=ROSE / evening=LAV so the toggle still tracks the time-of-day
      // theme of the hero card directly below it.
      backgroundColor: interpolateColor(progress.value, [0, 1], [ROSE, LAV]),
    };
  });
  // Active label → white (on the solid pill); inactive → TXTSUB. Mirrors
  // PlanScreen.tabText's active '#fff' / inactive TXTSUB exactly.
  const morningTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], ['#FFFFFF', TXTSUB]),
  }));
  const eveningTextStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [TXTSUB, '#FFFFFF']),
  }));
  const onToggleLayout = (e: LayoutChangeEvent) => {
    toggleWidth.value = e.nativeEvent.layout.width;
  };

  // displayRefFor: the shared fr/de psalm-numbering helper — the SAME string
  // keys the saved-verses heart and drives the chapter jump, so all surfaces
  // agree (swarm F2, 2026-08-30).
  const liveVerseRef = dailyVerse
    ? localizeReference(lang, displayRefFor(dailyVerse, lang))
    : '';
  const liveVerseText = dailyVerse?.modernText || '';

  // Single source of truth for "open today's verse in the reader" — the verse
  // ref tap, the More → Read full chapter action, and any future entry point
  // all funnel through here so the reader gets a consistent dim-and-highlight
  // focus on this exact verse range.
  // ── Tap instrument for the "nothing happens when I tap a card" report ──────
  //
  // The reported symptom has TWO possible causes and they need opposite fixes:
  // the touch never reaches us (something is over the card, or its native hit
  // region is stale), or the touch arrives and `navigate` does nothing. Auditing
  // overlays cannot tell them apart, and neither can a screenshot.
  //
  // So every home-screen navigation logs its intent. `logScreenView` already
  // fires on every navigation-state change (App.tsx), so in Firebase DebugView:
  //   home_nav_tap  then  screen_view  → the tap and the navigation both worked
  //   home_nav_tap  and NO screen_view → the touch landed, navigation was dropped
  //   no home_nav_tap at all           → the touch never reached the row
  // Keep this. It costs one event per deliberate tap and it is the only thing
  // that turns "sometimes it does nothing" into a decidable question.
  // The log goes FIRST so the DebugView sequence reads tap → screen_view, and it
  // is wrapped because a diagnostic must never become the thing that eats the
  // tap. `logEvent` is async and already swallows its own errors, so this cannot
  // fire today — it is here so that stays true if it is ever made synchronous.
  const navTap = (target: string, run: () => void) => {
    try { logEvent('home_nav_tap', { target }); } catch { /* never block the navigation */ }
    run();
  };

  const openVerseInBible = () => {
    // CANONICAL (KJV) numbering goes into the focus — BibleScreen converts
    // it to the active edition itself (constants/versification.ts). Passing
    // `verse_local` here (2026-09-04) converted fr/de psalms twice and
    // highlighted the verse AFTER the one she read; `verse_local` is for
    // DISPLAY only.
    const ref = dailyVerse ? dailyVerse.reference.full_reference : undefined;
    const focus = ref ? parseReference(ref) : null;
    navigation.navigate('Tabs', focus
      ? { screen: 'bible', params: { focus } }
      : { screen: 'bible' });
  };

  return (
    <View style={styles.screenRoot}>
    <ScrollView
      ref={mainScrollRef}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 4 }]}
      onScroll={e => { scrollYRef.current = e.nativeEvent.contentOffset.y; }}
      scrollEventThrottle={32}
    >
      {/* Header */}
      <TabSection delay={0}>
      <View style={styles.header}>
        <View style={{ marginTop: 15, marginLeft: 8 }}>
          <Text style={styles.dateText}>{dateStr.toUpperCase()}</Text>
          <Text style={styles.greetText}>{greeting}</Text>
        </View>
        <View style={styles.headerRight}>
          {/* Anchor for the first-run tour's step 2 — the whole chip, not just
              the digit (streakRef, which the celebration star flies to). */}
          <View ref={streakChipRef} collapsable={false}>
          <TouchableOpacity onPress={() => navigation.navigate('Streak')} style={styles.streakBadge}>
            <SparkBurst triggerKey={streakBurstKey} color={GOLD} secondaryColor={ROSE} size={110} compact style={{ position: 'absolute', alignSelf: 'center' }} />
            <View style={styles.streakFlame}>
              <FireFlame size={24} animated />{/* 28 → 24 (-15 % per user); chip unchanged, stays centered */}
            </View>
            <View ref={streakRef} collapsable={false}>
              <Animated.Text style={[styles.streakNum, streakNumStyle]}>{displayedStreak}</Animated.Text>
            </View>
            {/* Sweeping orange→red border that orbits the badge twice in
                the first ~5 s after entering the screen, then fades. The
                values mirror styles.streakBadge so any width/height/radius
                tweak there must be reflected here too. */}
            <StreakBorderAnim width={63} height={34} borderRadius={17} />{/* matches streakBadge after the -10 % w / -15 % h resize */}
          </TouchableOpacity>
          </View>
          <TouchableOpacity
            onPress={() => navigation.navigate('Tabs', { screen: 'profile' })}
            activeOpacity={0.85}
          >
            {/* Mirrors ProfileScreen exactly: photoUri wins over the
                gradient + initial fallback. The hardcoded "S" was a stray
                placeholder from the early header mockup — not pulled from
                user state, so it desynced as soon as the user picked any
                other initial in Profile. */}
            <AvatarImage uri={user?.photoUri} initials={initials} style={styles.avatar} textStyle={styles.avatarText} />
          </TouchableOpacity>
        </View>
      </View>
      </TabSection>

      {/* Week fire strip (owner 2026-08-22, replacing the Daily Rhythm bar):
          the current week as date numbers — sapling final-frame for one
          prayer, flame for both. Past days of THIS week open the make-up
          sheet (owner 2026-09-13). The wrapper ref is the streak-star flight
          origin. */}
      <TabSection delay={15}>
        <View style={{ paddingHorizontal: P }} ref={weekStripRef} collapsable={false}>
          <WeekFireStrip onPressDay={setMakeupYmd} />
        </View>
      </TabSection>

      {/* Morning/Evening toggle + hero card — animated as one group so the
          toggle and the card it controls lift together. */}
      <TabSection delay={30}>{/* fills the slot the merged progress section vacated */}
      <View style={styles.toggle} onLayout={onToggleLayout}>
        {/* Soft-tint indicator — light ROSE / LAV fill at 12 % alpha, no
            border, no BlurView, no specular highlight. The frosted-glass
            treatment was retired per user; selection now reads via the
            tint colour + the text colour change alone. */}
        <Animated.View pointerEvents="none" style={[styles.toggleIndicator, indicatorStyle]} />
        {(['morning', 'evening'] as const).map(s => {
          const isM = s === 'morning';
          return (
            <TouchableOpacity
              key={s}
              onPress={() => setMorning(isM)}
              style={styles.toggleBtn}
              activeOpacity={0.8}
            >
              <Animated.Text style={[styles.toggleText, isM ? morningTextStyle : eveningTextStyle]}>
                {t(isM ? 'prayer.toggle.morning' : 'prayer.toggle.evening')}{isM && mDone ? ' ✓' : ''}{!isM && eDone ? ' ✓' : ''}
              </Animated.Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Hero verse card. Inline paddingTop sets the toggle ↔ card gap;
          decoupled from the default 14-px `section` paddingTop so the other
          two section blocks below stay untouched. 11 → 13.2 → 18.2 → 15.2 (-3 px per user).
          Horizontal inset is the plain section gutter (P = 17) — it used to sit
          2 px further in, and the owner (2026-09-06) wants every card on this
          screen, the share image included, on exactly the same left/right edge. */}
      <View style={[styles.section, { paddingTop: 15.2 }]}>
        <VerseHeroCard
          cardRef={heroRef}
          morning={morning}
          ymd={todayYmdStr}
          canStart={canStart}
          canReplay={slotDone}
          readyToSwitch={readyToSwitch}
          onSwitchTab={() => setMorning(!morning)}
          waitLabel={waitLabel}
          waitHint={waitHint}
          bgSource={prayerBg.imageFor(morning ? 'morning' : 'evening')}
          onBgError={() => prayerBg.reportImageFailure(morning ? 'morning' : 'evening')}
          cardLabel={morning ? labels.verseOfDay : labels.verseOfNight}
          verseRef={dailyVerse
            ? localizeReference(lang, displayRefFor(dailyVerse, lang))
            : ''}
          verseText={dailyVerse?.modernText || ''}
          onBegin={() => navigation.navigate('PrayerFlow', { kind: morning ? 'morning' : 'evening' })}
          onOpenRef={openVerseInBible}
          onShare={() => setShowShare(true)}
          onComment={() => setCommentsCtx({
            ymd: todayYmdStr,
            slot: morning ? 'morning' : 'evening',
            count: dailyCount(todayYmdStr, morning ? 3 : 4, 36, 20),
          })}
          onMore={(anchor) => setMoreAnchor(anchor)}
        />
      </View>

      {/* This Week section removed per user — kept this anchor so a future
          search for the label surfaces the intentional removal and doesn't
          trigger a "regression" re-add. */}

      {/* Psalms for You section removed per user — left this comment so a
          future search for the label still surfaces the intentional removal
          and doesn't trigger a "regression" re-add. */}

      </TabSection>

      {/* Today's mood — the check-in's own return path (owner 2026-09-24):
          nothing logged → the ritual opens by hand; logged → the day's face,
          time and note, tap to review or edit. Fixed 90 pt in every state. */}
      <TabSection delay={36}>
        <View style={[styles.section, { paddingTop: 24 }]}>
          <TodayMoodCard ymd={todayYmdStr} onOpenDetail={() => setMoodDetailOpen(true)} />
        </View>
      </TabSection>

      {/* My Prayers — the journal's front door on the prayer tab (owner
          2026-09-28), the mood card's twin: same 90-pt row, her most recently
          touched prayer or the invitation. The wrapper View is the guide's
          anchor (measured in window coordinates, so collapsable={false}). A
          tap while the spotlight is up is the guide succeeding — end it first
          so the scrim is gone before the push starts. */}
      <TabSection delay={38}>
        <View style={[styles.section, { paddingTop: 24 }]}>
          <View ref={journalCardRef} collapsable={false}>
            <PrayerJournalCard
              onOpen={(segment) => navTap('prayer_journal', () => {
                if (journalGuide.stage !== 'idle') journalGuide.finish('card_tap');
                navigation.navigate('PrayerJournal', { segment, from: 'home' });
              })}
            />
          </View>
        </View>
      </TabSection>

      {/* Daily Affirmations + Night Sanctuary quick entry pair (PRD-2 & PRD-3).
          Two flat white cards side by side so both calm-space rituals stay
          discoverable without lengthening the home scroll stack. */}
      <TabSection delay={41}>
        <View style={[styles.section, { paddingTop: 14 }]}>
          <View style={styles.sanctuaryRow}>
            <TouchableOpacity
              style={styles.sanctuaryTile}
              activeOpacity={0.85}
              onPress={() => navTap('affirmations', () => navigation.navigate('Affirmations'))}
            >
              <AnimatedIllustration name="onboarding_sunrise" size={44} style={{ marginBottom: 8 }} />
              <Text style={styles.sanctuaryTitle} numberOfLines={1}>{t('home.affirmations.title')}</Text>
              <Text style={styles.sanctuarySub} numberOfLines={1}>{t('home.affirmations.sub')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.sanctuaryTile}
              activeOpacity={0.85}
              onPress={() => navTap('night_sanctuary', () => navigation.navigate('NightSanctuary', { from: 'home' }))}
            >
              <AnimatedIllustration name="night_moon_lantern" size={44} style={{ marginBottom: 8 }} />
              <Text style={styles.sanctuaryTitle} numberOfLines={1}>{t('home.nightSanctuary.title')}</Text>
              <Text style={styles.sanctuarySub} numberOfLines={1}>{t('home.nightSanctuary.sub')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TabSection>

      {/* Her Story and False Friends — the two photo cards — moved from under
          the verse hero to under the quiz block (owner 2026-09-29: the
          AI-looking photo must not lead the screen). See the block after
          QuizChallengeCard below. */}

      {/* Gospel & Psalm — 89-day plan entry. Two cards (Morning + Evening)
          sit directly below the Start prayer CTA; their place relative to My
          Reading Plans is decided per reader (see the ordered block below). */}
      {/* Each block below gets its OWN <TabSection>. They used to share one
          giant animated wrapper with the toggle + hero, which meant a height
          change anywhere in the block (the Gospel cards hydrating, a plan
          being started) invalidated the native touch regions of every element
          under it on Android — they rendered but ate every tap. One wrapper
          per block keeps each animated subtree small and self-contained. */}
      {/* Gospel & Psalm and My Reading Plans — the ORDER FOLLOWS HER (owner
          2026-09-24): a reader with plans in progress who never opened the
          89-day plan sees her plans first, and after that whichever she used
          more recently leads (services/homeOrder). Stable keys keep both
          blocks mounted across a swap; the entrance delays follow the slot. */}
      {(plansFirst ? ['plans', 'gp'] : ['gp', 'plans']).map((block, i) => block === 'gp' ? (
      <TabSection key="gp" delay={i === 0 ? 45 : 60}>
      <View style={[styles.section, { paddingTop: 24 }]}>
        <GospelPsalmCards
          onOpen={(slot) => navTap(`gospel_${slot}`, () => navigation.navigate('GospelPsalm', { slot }))}
        />
      </View>
      </TabSection>
      ) : (
      <TabSection key="plans" delay={i === 0 ? 45 : 60}>
      {/* My Reading Plans — one flat card: active plans (top-3 by progress,
          3:5 cropped covers + progress rings) over personalized suggestions
          (services/planRecommendations.ts scoring on the onboarding answers),
          with a footer nudge + outlined More Plans → explore tab. Replaces
          the old "Plans In Progress" rows + empty-state Explore button. */}
      <View style={[styles.section, { paddingTop: 24 }]}>
        <MyReadingPlansCard
          model={readingPlansModel}
          onOpenPlan={(slug) => navTap('plan_row', () => navigation.navigate('FeaturedPlanDetail', { slug }))}
          onExplore={() => navTap('more_plans', () => navigation.navigate('Tabs', { screen: 'plan', params: { tab: 'explore', reset: Date.now() } }))}
        />
      </View>
      </TabSection>
      ))}

      {/* Seasonal Christmas & Advent Plans banner — ~353×156 full-bleed
          editorial photo card right after the daily reading cards so the 20
          Christmas & Advent plans are discoverable on the very first scroll. */}
      <TabSection delay={64}>
        <View style={[styles.section, { paddingTop: 24 }]}>
          <ChristmasPlansBanner
            onOpen={() => navTap('xmas_plans', () => navigation.navigate('PlanCategory', {
              primary: 'christmas',
              title: t('plansMeta.section.christmas'),
            }))}
          />
        </View>
      </TabSection>

      {/* Bible Stories Season 1 weaving card (Touchpoint #1) — opens next unread
          2-minute 3-act micro-episode or the 12-episode hub. */}
      <TabSection delay={65}>
        <View style={[styles.section, { paddingTop: 18 }]}>
          <BibleStoriesHomeCard
            onOpenEpisode={(id) => navTap('bible_story', () => navigation.navigate('BibleStory', { id, from: 'home' }))}
            onOpenHub={() => navTap('bible_stories_hub', () => navigation.navigate('BibleStoriesHub'))}
          />
        </View>
      </TabSection>

      {/* TouchPoints — "I'm wondering about…" topic chips on a silk gradient
          (owner 2026-09-05). Moved below My Reading Plans on 2026-09-06 (owner):
          the two structured reading entries first, then the one that starts
          from a feeling. */}
      <TabSection delay={67}>
      <View style={[styles.section, { paddingTop: 24 }]}>
        <TouchPointsCard
          answers={obAnswers}
          todayYmd={todayYmdStr}
          onOpenTopic={(id, season) => navTap('touchpoint', () => { try { logEvent('touchpoints_topic', { topic: id, source: 'home', season: season ? 1 : 0 }); } catch {} navigation.navigate('TopicGuide', { id }); })}
          onSeeAll={() => navTap('touchpoints_all', () => navigation.navigate('Topics'))}
        />
      </View>
      </TabSection>

      {/* Daily Grace Walk — 4-stage post-prayer interactive journey (Stage 1 Prayer
          through Stage 4 Blessing Seal). Always reachable from Home as well as via
          PrayerFlow's post-Amen WeeklyProgressView Next CTA. */}
      <TabSection delay={66}>
        <GraceWalkCard
          onPress={() => navTap('grace_walk', () => navigation.navigate('GraceWalk', { from: 'home' }))}
        />
      </TabSection>

      {/* Scripture Memory — 4-level verse memorization card.
          Sits right above Quiz Challenge so both interactive habits stay easy to
          discover on Home. */}
      <TabSection delay={67}>
        {(() => {
          const memRef = dailyVerse
            ? localizeReference(lang, displayRefFor(dailyVerse, lang))
            : '';
          const memText = dailyVerse?.modernText || '';
          return (
            <ScriptureMemoryCard
              verseRef={memRef}
              verseText={memText}
              onPress={() => navigation.navigate('ScriptureMemory', {
                source: 'today',
                ...(memRef && memText ? { ref: memRef, text: memText } : {}),
              })}
            />
          );
        })()}
      </TabSection>

      {/* Quiz Challenge — directly below My Reading Plans (per user). Renders
          nothing until the CDN bank has landed, so a device that has never been
          online simply doesn't see it. delay 68 keeps it inside the existing
          60 → 75 cascade rather than extending the tail. */}
      {/* No wrapper View here on purpose: the card hides itself when the CDN
          bank hasn't landed, and a padded wrapper around a null child would
          leave a 20 px gap on the home screen of every offline user. The card
          owns its own outer spacing so "hidden" really means zero height. */}
      <TabSection delay={68}>
        <QuizChallengeCard
          onPress={() => navigation.navigate('Quiz')}
          onOpenCollection={() => navigation.navigate('PuzzleCollection')}
        />
      </TabSection>

      {/* Her Story — a three-day story. Its own TabSection: the card is a
          fixed-height photo block (272 pt, folding to 136 once the story is
          read), and a block of its own keeps its neighbours' touch regions
          stable. Sat straight under the verse card from 2026-09-19; under the
          quiz block since 2026-09-29 (owner: the AI-looking photo card should
          not lead the screen — and the text is still to be revised). */}
      {storiesReady && currentStory && (
        <TabSection delay={70}>
          <View style={[styles.section, { paddingTop: 24 }]}>
            <StoryCard
              onOpen={(id) => navTap('story', () => navigation.navigate('Story', { id, src: 'home' }))}
              onArchive={() => navTap('story_archive', () => navigation.navigate('StoryArchive'))}
            />
          </View>
        </TabSection>
      )}

      {/* False Friends — the KJV word deck, the same photo card as Her Story,
          right under it (owner 2026-09-19); it follows Her Story down. */}
      {falseFriendsOn && lang === 'en' && (
        <TabSection delay={72}>
          <View style={[styles.section, { paddingTop: 24 }]}>
            <FalseFriendsCard onOpen={() => navTap('false_friends', () => navigation.navigate('FalseFriends'))} />
          </View>
        </TabSection>
      )}

      <TabSection delay={75}>
      {/* Continue Reading — wrapped in a white card matching PlanProgressCard
          above (same #FFF bg, 9.8 radius, paddingVertical 11.4, shadow), so
          the home screen reads as a consistent stack of cards. Progress is
          shown as percentage + filled track on the right of the % — the
          track is `flex: 1` so it always spans the remaining width. */}
      {/* Unified 24pt section rhythm (owner 2026-09-06). */}
      <View style={[styles.section, { paddingTop: 24 }]}>
        {/* Unified section pattern (owner 2026-09-06): the title lives INSIDE
            the container card, like My Reading Plans / Quiz Challenge. */}
        <View style={styles.progressCard}>
        <Text style={styles.cardSectionTitle}>{t('prayer.section.bibleProgress')}</Text>
        <TouchableOpacity
          onPress={() => navTap('continue_reading', () => navigation.navigate('Tabs', { screen: 'bible' }))}
          activeOpacity={0.85}
          style={styles.continueRow}
        >
          {/* An actual Bible book (owner 2026-09-05) — square crop of the
              gp_psalm_019 art (open book under the sunrise, blank pages so it
              reads in every language). Bundled, so it renders instantly and
              offline; replaces the old pink-gradient glyph tile. */}
          <Image
            source={require('../../assets/bible_progress_book.jpg')}
            style={styles.continueIcon}
            resizeMode="cover"
          />
          <View style={styles.continueMeta}>
            <Text style={styles.continueTitle} numberOfLines={1} ellipsizeMode="tail">
              {t('prayer.continueReading.line', { book: continueBookName, n: lastRead.chapter })}
            </Text>
            <View style={styles.continueProgressRow}>
              <Text style={styles.continuePct}>{continuePct}%</Text>
              <View style={styles.continueProgressTrack}>
                <View style={[styles.continueProgressFill, { width: `${continuePctWidth}%`, backgroundColor: ROSE }]} />
              </View>
            </View>
          </View>
          <Feather name="chevron-right" size={22} color={TXTSUB} />
        </TouchableOpacity>
        </View>
      </View>
      </TabSection>

      {/* Share-our-app promo — the very bottom of the home stack (owner
          2026-08-22). Fixed square box: its height never changes after mount,
          which is the whole defense against the frozen-touch-region bug. */}
      <TabSection delay={82}>
        {/* paddingTop 24 — this screen spaces sections via the NEXT section's
            own top padding (base 14, headed sections 25); with no heading of
            its own the card needs the gap explicitly or it sits flush against
            the Continue Reading card above. */}
        <View style={[styles.section, { paddingTop: 24 }]}>
          <SharePromoCard />
        </View>
      </TabSection>

      <View style={{ height: insets.bottom + 23 }} />

      {/* Overlays are wrapped in Modal so they render on a separate native
          layer above the tab content. Earlier they sat as siblings of this
          ScrollView under a flex:1 wrapper, which broke ScrollView's "fill
          the screen" sizing — the screen rendered without its scrollable
          viewport and started to swallow taps in the lower half. */}
      {/* The MODAL ITSELF is conditionally mounted — one step beyond the earlier
          conditional-child fix, which protected the child (and sheetDepth) but
          not the WINDOW. On iOS `_shouldShowModal()` is `visible || isRendered`,
          and isRendered clears only on the native onDismiss; sharing switches
          apps (WhatsApp/Instagram) at exactly the moment that callback gets
          dropped, so a kept-mounted Modal with visible=false could strand a
          TRANSPARENT native window whose onStartShouldSetResponder eats every
          touch — "I shared, came back, and the home screen was dead". Unmounting
          the element tears the native window down regardless of isRendered. */}
      {showShare && !!liveVerseRef && !!liveVerseText && (
      <Modal
        visible
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => setShowShare(false)}
      >
        <ShareVerseSheet
          reference={liveVerseRef}
          text={liveVerseText}
          onClose={() => setShowShare(false)}
          // Pass the live prayer-bg image so the share card matches the
          // verse card the user just tapped — no more pink/lav placeholder.
          bgSource={prayerBg.imageFor(morning ? 'morning' : 'evening')}
        />
      </Modal>
      )}

      {/* Verse comment sheet — decorative community reactions (canned), but
          DETERMINISTIC per (ymd, slot): the same thread every open, with the
          user's likes persisted for the day. `count` uses the SAME per-day
          formula + salt as the hero card's badge, so the sheet renders exactly
          the number the card advertised. */}
      {/* Same conditional-mount rule as the share Modal above. */}
      {commentsCtx && (
        <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => setCommentsCtx(null)}>
          <CommentsSheet {...commentsCtx} onClose={() => setCommentsCtx(null)} />
        </Modal>
      )}

      {/* Make-up sheet (owner 2026-09-13) — a past day of this week, tapped on
          the strip. Picking a missed slot hands PrayerFlow that date: `day` is
          the date's day-of-cycle (today's minus the calendar distance; getVerse
          cycles negative values) so the verse matches the day, and
          `makeupYmd` makes the completion land on that date. Conditional mount,
          same rule as the share Modal above. */}
      {/* Today's mood review / edit — the dashboard's own day sheet, for today.
          Conditional mount, same rule as the share Modal above. */}
      {moodDetailOpen && (
        <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => setMoodDetailOpen(false)}>
          <DayDetailSheet dateKey={todayYmdStr} onClose={() => setMoodDetailOpen(false)} />
        </Modal>
      )}

      {makeupYmd != null && (
        <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => setMakeupYmd(null)}>
          <MakeupPrayerSheet
            ymd={makeupYmd}
            onClose={() => setMakeupYmd(null)}
            onPick={(kind) => {
              const ymd = makeupYmd;
              setMakeupYmd(null);
              const day = todayDay - (dayNumber(todayYmdStr) - dayNumber(ymd));
              navTap(`makeup_${kind}`, () => navigation.navigate('PrayerFlow', { kind, day, makeupYmd: ymd }));
            }}
          />
        </Modal>
      )}

      {moreAnchor && (
        <Modal
          visible
          transparent
          animationType="none"
          statusBarTranslucent
          onRequestClose={() => setMoreAnchor(null)}
        >
          <MoreMenu
            anchor={moreAnchor}
            onClose={() => setMoreAnchor(null)}
            onSeePastDays={() => {
              setMoreAnchor(null);
              navigation.navigate('PastVerses');
            }}
            onReadFullChapter={() => {
              setMoreAnchor(null);
              openVerseInBible();
            }}
          />
        </Modal>
      )}

    </ScrollView>
      {/* Celebration star — IN-SCREEN overlay, deliberately NOT a Modal.
          An RN Modal is a native full-screen window that swallows every touch
          in the app while visible, no matter what pointerEvents its children
          set — so any path that left `starOverlayVisible` stuck true (e.g. the
          flight animation getting cancelled) froze the ENTIRE screen behind an
          invisible wall (reported as the midnight lock-up). A plain sibling
          View with pointerEvents="none" can never intercept anything, killing
          that whole failure class. Anchors are measured in window coordinates,
          which map 1:1 onto this screen-root overlay. */}
      {starOverlayVisible && (
        <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
          <Animated.View style={[styles.starOverlay, starStyle]}>
            <Sparkle size={28} />
          </Animated.View>
        </View>
      )}

      {/* Asks "Are you satisfied with Her Bible?" when the user is back on the
          home screen (moved off the prayer-end scene). Self-gates via cadence +
          the nudge coordinator. */}
      <RatePromptHost />
      {/* Rookie streak guide (2 steps: flame pill here → milestone card on the
          streak screen). Coordinator-managed; renders nothing itself. */}
      <StreakGuideTrigger />
      {/* Plan-discovery nudge for users who have never opened the Plan tab —
          fires only while the prayer CTA is quiet. */}
      <PlanGuideTrigger ctaQuiet={!(canStart || readyToSwitch)} />
      {/* The "My Prayers" card's once-ever spotlight — after her first
          completed prayer (new user) or on the first visit of this build
          (existing user). Coordinator-managed; renders nothing itself. */}
      <PrayerJournalGuideTrigger />

      {/* "Finish a set, earn a reward card." Only in the afternoon lull —
          everything for today is done and evening prayer has not opened yet —
          and only after midday, which keeps it away from the morning open where
          the reminder ask, the login prompt and the mood ritual already
          compete for the coordinator's two slots. */}
      <QuizPromoHost inGap={mDone && !eDone && now.getHours() >= 12 && now.getHours() < 18} />

      {/* One of the last three days has exactly one prayer done → the photo
          card that walks her to the other one (owner 2026-09-24). Strong:
          ignores the budget, second only to the recap and the tour. */}
      <MissedPrayerHost todayYmd={todayYmdStr} />
      {/* "A Psalm before sleep" — 21:00–00:59, once a night, budgeted. */}
      <BedtimePsalmHost todayYmd={todayYmdStr} hour={now.getHours()} />
    </View>
  );
}

// Applies the user's Comfort Text preference (DisplayScaleContext) to the main
// daily verse hero copy while preserving the exact baseline sizing when off.
function ComfortHeroVerseText({ text }: { text: string }) {
  const { isComfort, fs } = useDisplayScale();
  if (!isComfort) return <Text style={styles.heroText}>{text}</Text>;
  const size = fs(17.82, 23);
  return <Text style={[styles.heroText, { fontSize: size, lineHeight: Math.round(size * 1.42) }]}>{text}</Text>;
}

// Soft 4-point sparkle used by the celebration star. White core with a
// gentle gold edge so it reads against any of the gradient colors below.
function Sparkle({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 0 C12.6 8, 16 11.4, 24 12 C16 12.6, 12.6 16, 12 24 C11.4 16, 8 12.6, 0 12 C8 11.4, 11.4 8, 12 0 Z"
        fill="#F4D58A"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  // Screen root wraps the ScrollView so the celebration star can live in a
  // sibling pointerEvents-none overlay (window-coordinate aligned) instead of
  // a touch-swallowing Modal.
  screenRoot: { flex: 1 },
  scroll: {
    paddingTop: 5,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: P,
    paddingTop: 6,
    paddingBottom: 5,
  },
  dateText: {
    fontSize: 13.3,                                                             // 12.65 → 13.3 (+5 % per user)
    color: TXTSUB,
    letterSpacing: 1.8,
    marginBottom: 2,                                                            // +2 px before the greeting (per user)
    fontFamily: FONTS.lora,
  },
  greetText: {
    fontSize: 25.34,                                                            // 23.04 → 25.34 (+10 % per user)
    fontWeight: '600',
    color: TXT,
    fontFamily: FONTS.loraBold,
    marginLeft: -3,                                                              // -3 px on this line only — parent wrapper marginLeft 8 stays for the date above
    marginTop: -3,                                                              // -3 px leading per user — tightens the gap below the date
    marginBottom: 7,                                                            // 2 → 7 (+5 px trailing per user) — opens the gap below "Good Morning"
  },
  // Header row — `gap: 0` and `avatar.marginLeft: -3` makes the pink avatar
  // circle sit ~3 px over the streak badge's right edge (about 5 % of the
  // avatar's 40 px width per user). The streak badge keeps its own size so
  // the flame + number aren't squeezed.
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
  },
  // Streak badge: width 70 → 63 (-10 %), height 40 → 34 (-15 %). Border
  // radius drops in step so the pill stays a perfect rounded chip. Flame
  // icon + number digit sizes are NOT touched per user — only the chip
  // background shrinks. If you tweak any of these, also update the
  // <StreakBorderAnim> props in the JSX so the SVG stroke tracks the
  // badge's actual edge.
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 6,
    gap: 2,
    width: 63,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  // marginTop -3 was -5 — flame slides DOWN 2 px per user (the previous
  // offset pulled it slightly above the digit baseline; the new value
  // centers it visually with the number).
  streakFlame: { marginTop: -3 },
  streakNum: { fontSize: 15.9, fontWeight: '700', color: TXT },                 // 18.7 → 15.9 (-15 % per user)
  // Avatar — stays 40×40 (user explicitly excluded the avatar from the
  // resize). `marginLeft: -3` overlaps the streak badge's right edge by
  // ~5 % of avatar width so the two chips read as a connected cluster
  // rather than two free-floating pills.
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    marginLeft: -3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Down from 22 → 18 to keep the 45 %-of-circle ratio the previous 50 px
  // avatar had (22/50 ≈ 0.44 → 18/40 = 0.45). 22 pt in a 40 px circle felt
  // crowded.
  avatarText: { fontSize: 18, fontWeight: '700', color: '#fff' },
  starOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 28,
    height: 28,
    shadowColor: '#F4D58A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 12,
    elevation: 8,
  },
  // Morning / Evening toggle — outer wrap shrunk -15 % per user (not the
  // inner indicator chip, which keeps its inset-from-wrapper relationship
  // via top/bottom/left: 2). Outer dimensions:
  //   • padding 3 → 2 (saves 2 px total)
  //   • borderRadius 22 → 18 (proportional to the shorter pill)
  //   • button paddingVertical 9.35 → 7 (saves ~4.7 px total)
  // Net outer height: ~45 px → ~38 px (−15 %).
  toggle: {
    flexDirection: 'row',
    marginHorizontal: P,
    marginTop: 12,                                                               // 9 → 12 (+3 px before, per user)
    marginBottom: 0,                                                             // -3 → 0 (+3 px after, per user)
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.90)',
    borderRadius: 18,
    padding: 2,
    position: 'relative',
  },
  toggleIndicator: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 2,
    borderRadius: 15,
  },
  // Inner pill — paddingVertical 8.5 to match PlanScreen.tab 1:1 (was 7), so
  // the Morning/Evening strip is exactly the same height as Current/Explore/
  // Completed. radius 15 + the container's radius 18 / padding 2 already match.
  toggleBtn: {
    flex: 1,
    paddingVertical: 8.5,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontSize: 17.28,                                                             // 16 → 17.28 (+8 % per user)
    fontWeight: '600',
    fontFamily: FONTS.latoBold, letterSpacing: 0.4,
  },
  section: {
    paddingHorizontal: P,
    paddingTop: 14,
  },
  heroCard: {
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    // Subtle drop shadow per user (-30 % vs a normal card shadow). iOS
    // accepts a shadow on the same node; no Android elevation because it
    // renders as a gray rectangle during react-navigation tab transitions
    // (same artifact we removed from ProfileScreen's cards).
    // Fallback background while the CDN photo is still downloading on the
    // first launch — keeps the card from flashing the screen's gray as the
    // <ImageBackground> mounts. The tonal gradient renders on top so the
    // user sees a tinted card, then the photo fades in once it's cached.
    backgroundColor: PHOTO_CARD_BG,
  },
  // Scrim geometry: top breath covers the label/ref zone, bottom fade rises
  // from the card's bottom edge up past the action row.
  heroScrimTop: { position: 'absolute', top: 0, left: 0, right: 0, height: '28%' },
  heroScrimBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '30%' },
  heroCardImage: {
    // Photo must respect the same corner radius as the outer card so the
    // veil + content composite cleanly. Without this, RN draws the image at
    // its native rectangle and clips behind the rounded mask, which can
    // ghost a 1-px hairline on the corners during the tab transition.
    borderRadius: CARD_RADIUS,
  },
  // All text-to-card-edge distances trimmed −3 px per user. The hero card
  // has three horizontal-padding gates: `heroTop` (label + ref), `heroBody`
  // (verse text), `heroActions` (action labels). Each one drops by 3 on
  // both sides — kept asymmetric where it was (heroTop's left padding was
  // +4 vs right, so it stays +4 after the trim).
  heroTop: {
    paddingTop: 22,
    paddingBottom: 0,
    paddingLeft: 19,                                                            // 23 → 19 — aligns label/ref left edge with the verse body (heroBody paddingHorizontal: 19) per user
    paddingRight: 19,                                                            // matches heroBody right padding too
  },
  heroLabel: {
    fontSize: 12.5,                                                             // caption tier (scale normalized 2026-09-06)
    color: 'rgba(255,255,255,0.65)',
    marginBottom: 5,
  },
  heroRefBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
  },
  heroRef: {
    fontSize: 18.3,                                                              // 20.33 × 0.9 (-10 %)
    fontWeight: '700',
    color: '#fff',
    letterSpacing: 0.3,
  },
  heroRefChev: {
    marginLeft: 4,
    marginTop: 2,
  },
  heroBody: {
    paddingTop: 32,
    paddingBottom: 28,
    paddingHorizontal: 19,                                                       // 22 → 19 (-3)
  },
  heroText: {
    fontFamily: FONTS.merriweather,                                            // Merriweather per user — matches the reader body face
    fontSize: 17.82,                                                             // 19.16 × 0.93 (second -7 % per user 2026-08-21). Affects both Verse of the Day + Verse of the Night cards (same hero component)
    lineHeight: 25.15,                                                           // 29.59 × 0.85 (-15 % per user 2026-08-21) — ratio 1.41, still open enough for Merriweather
    color: 'rgba(255,255,255,0.96)',
  },
  heroActions: {
    flexDirection: 'row',
    paddingHorizontal: 6,                                                        // 9 → 6 (-3)
    paddingTop: 5,
    paddingBottom: 14,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 7,
  },
  actionLabel: {
    fontSize: 12, // 9.23→10.15→11.17 (+10 % twice per user) → 12: the app-wide floor (owner 2026-09-29); icons unchanged
    fontWeight: '700',                                                           // bolder per user (was 500)
    letterSpacing: 0.3,
  },
  // No `marginHorizontal` — the parent `section` already insets by P, so
  // alignSelf: 'stretch' here makes the button span the same width as the
  // hero card above it. Adding margin would inset the button an extra P on
  // each side, leaving it 2 × P narrower than the card (the previous
  // mismatch the design called out).
  // Pulsing CTA, split in three so the touch target is never Reanimated-owned:
  // `ctaWrap` is a PLAIN view carrying the geometry the old single `startBtn`
  // style had (marginTop 11 / marginBottom 10 / height 46.94 — layout is
  // pixel-identical to before the split), `ctaPulseBg` is the breathing fill
  // behind it, and `ctaHit` is the static, full-bleed touchable.
  ctaWrap: {
    marginTop: 11,
    marginBottom: 10,
    height: 46.94,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  ctaPulseBg: { ...StyleSheet.absoluteFillObject, borderRadius: BTN_RADIUS },
  ctaHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  startBtnText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  // Wait-state button — slightly smaller than the active Start CTA so it
  // visually recedes, tinted with the active accent at low opacity. Matches
  // startBtn's full card-width by relying on `section`'s padding (no extra
  // marginHorizontal) — keeps the slot's footprint stable across states so
  // the layout doesn't shift when the button toggles wait ↔ active.
  waitBtn: {
    marginTop: 16,
    marginBottom: 10,
    height: 48,
    borderRadius: BTN_RADIUS,           // buttons follow the token (was a one-off 24→16.8)
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waitBtnText: {
    fontSize: 17.28,                    // 16 × 1.08 (+8 % per user)
    fontWeight: '600',                  // 700 → 600 paired with Lato bold per user
    letterSpacing: 0.3,
    fontFamily: FONTS.latoBold,         // was system default sans — now Lato bold per user
  },
  // Wait-state hint — centered viewport toast.
  // `hintOverlay` is the full-screen tap-to-dismiss scrim (very light tint —
  // this isn't a critical modal, just a friendly nudge).
  // `hintCard` is the floating message card itself.
  hintOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20,16,28,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  hintCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 22,
    paddingVertical: 18,
    maxWidth: 320,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 8,
  },
  hintText: {
    color: TXT,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  weekCard: {
    padding: 20,
    paddingBottom: 20,
  },
  weekHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  weekTitle: {
    fontSize: 13,                  // +7 % from 12
    fontWeight: '700',
    color: TXT,
    letterSpacing: 1.8,
  },
  weekSub: {
    fontSize: 13,                  // +7 % from 12
    color: TXTSUB,
    letterSpacing: 0.3,
  },
  weekDays: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  psalmsSection: {
    paddingTop: 18,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 13,
    paddingHorizontal: P,
  },
  // (the old "Plans In Progress" empty-state styles were removed with the
  // section — replaced by components/MyReadingPlansCard.)
  seeAll: {
    fontSize: 14,                    // +10% from 13
    fontFamily: NOTO_MED,            // non-title → Noto Sans
  },
  psalmsScroll: {
    paddingHorizontal: P,
    paddingBottom: 7,
    gap: 12,
  },
  psalmCard: {
    width: 164,
    borderRadius: CARD_RADIUS,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.92)',
    padding: 17,
    paddingHorizontal: 15,
  },
  psalmAccent: {},
  psalmAccentBar: {
    height: 3,
    width: 37,
    borderRadius: 3,
    marginBottom: 13,
  },
  psalmTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 12,
  },
  psalmTagText: {                    // tag label ("ANXIETY") — non-title
    fontSize: 12,                    // +10% from 11
    fontFamily: NOTO_BOLD,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  psalmName: {                       // "Psalm 46" / "Psalm 121" — kept at original size per request
    fontSize: 22,
    fontWeight: '600',
    color: TXT,
    marginBottom: 5,
    lineHeight: 26,
  },
  psalmSub: {                        // subtitle line — non-title
    fontSize: 14,                    // +10% from 13
    fontFamily: NOTO_REG,
    color: TXTSUB,
    lineHeight: 21,
    marginBottom: 14,
  },
  psalmRead: {                       // "Read →" link — non-title
    fontSize: 14,                    // +10% from 13
    fontFamily: NOTO_MED,
  },
  continueCard: {
    marginTop: 13,
    borderRadius: CARD_RADIUS,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.90)',
  },
  continueInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 22,             // 15 → 22 (~+47% so total card grows ~30%)
    paddingHorizontal: 17,           // tiny bump so chevron isn't glued to edge
    gap: 16,
  },
  // White card matching PlanProgressCard byte-for-byte: same #FFF bg, same
  // 9.8 radius, same paddingVertical 11.4 / paddingHorizontal 12, same
  // marginTop 12, and the same light shadow (height 1 / opacity 0.03 /
  // radius 3 / elevation 1). Keeps the home screen visually cohesive: the
  // "Plans In Progress" cards and "Bible Reading Progress" card are now
  // one continuous design language.
  // Unified container card (owner 2026-09-06): title inside, content rows bare.
  progressCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 16,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  cardSectionTitle: {
    fontSize: 20, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold,
    marginBottom: 12,
  },
  continueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  continueIcon: {
    width: 120,                      // 4:3 — same geometry family as the G&P banners' art
    height: 90,                      // (owner 2026-09-06; the art was re-cropped 4:3 to match)
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  continueMeta: { flex: 1 },
  continueProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,                                                               // 1 → 6 (+5 px per user) — extra breathing room between title and bar
  },
  continuePctSlot: {
    alignItems: 'flex-end',
    marginBottom: 4,
    minWidth: 36,
  },
  continueChevron: {
    flexShrink: 0,
    paddingLeft: 4,
  },
  continueCaption: {                 // "CONTINUE READING" caption — non-title
    fontSize: 13,                    // +10% from 12
    fontFamily: NOTO_BOLD,
    color: ROSE,
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  continueTitle: {                   // card title ("Joshua · Chapter 12")
    fontSize: 17,                     // row-title tier (scale normalized 2026-09-06)
    fontWeight: '600',
    color: TXT,
    fontFamily: FONTS.latoBold, letterSpacing: 0.5,                                                // Lato per user (was Lora); latoBold + 600 = the app's "Lato 600"
    marginBottom: 4,                                                           // breathing room before the progress row (was 0; single-line + ellipsis now)
  },
  continueProgressTrack: {
    flex: 1,                                                                     // sits to the right of the % label and fills the remaining row width — without `flex: 1` the View collapsed to 0 px and the bar was invisible
    marginRight: '10%',                                                          // trim the right end so the bar stops ~10% short of the card edge (per user) — shorter, less stretched
    height: 5,
    borderRadius: 4,
    backgroundColor: 'rgba(30,27,46,0.10)',
    overflow: 'hidden',
  },
  continueProgressFill: {
    height: '100%',
    borderRadius: 4,
  },
  continuePct: {                     // dynamic % badge — non-title
    fontSize: 15.12,                 // 14 × 1.08 (+8 % per user)
    fontFamily: FONTS.latoBold, letterSpacing: 0.4,      // Lato per user (was Noto bold)
  },
  sanctuaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  sanctuaryTile: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  sanctuaryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  sanctuaryTitle: {
    fontSize: 15.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  sanctuarySub: {
    marginTop: 3,
    fontSize: 12.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
});
