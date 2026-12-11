import React, { useEffect, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import AnimatedIllustration from './shared/AnimatedIllustration';
import Animated, {
  Easing, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming,
  interpolate, cancelAnimation, useReducedMotion,
} from 'react-native-reanimated';
import { ROSE, GOLD, LAV, TXT, TXTSUB, FONTS, CARD_RADIUS, BTN_RADIUS, GREEN_DONE } from '../constants/theme';
import { useScreenActive } from '../hooks/useScreenActive';

const CLAY_KEY = require('../../assets/clay/game-key.webp');
import {
  isStreakMilestone,
  StaggerReveal,
} from './shared/CelebrationMotion';
import { usePrayer } from '../state/PrayerContext';
import { useNotifications } from '../state/NotificationsContext';
import { useT } from '../i18n/useT';
import { useUILanguage } from '../state/UILanguageContext';
import { useGospelsPsalms } from '../state/GospelsPsalmsContext';
import GospelPsalmCards from './GospelPsalmCards';
import NextPlanCard from './NextPlanCard';
import QuizChallengeCard from './home/QuizChallengeCard';

// Hero animated gouache illustrations (morning → blooming rosebud sprout;
// day complete / evening → blooming floral streak flame). Low-end-safe GPU
// layered WebPs replacing the legacy Lottie JSONs.

// Gospel & Psalm banner artwork. The two bundled atmospheric photos (the same
// pair FollowHimScreen and the prayer-background fallback use) — BUNDLED, not
// CDN, because this banner appears the instant a prayer ends and a placeholder
// grey box there would look broken. Cover-cropped, then veiled left→right.

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// Language-aware ordinal for the "Your <Nth> day of prayer" line. The catalog
// splits the sentence into subPrefix/subSuffix around this token, so each
// language needs ITS OWN ordinal form — the old English-only suffixes leaked
// into every locale ("这是你本周的第 2nd 次祷告！", "Dein 2nd Gebet…").
// zh counts with a bare numeral (第 2 次), German ordinals are "2.",
// French feminine "1re/2e" (prière), Spanish/Portuguese feminine "2.ª/2ª"
// (oración/oração).
function ordinalFor(lang: string, n: number): string {
  switch (lang) {
    case 'zh-Hans':
    case 'zh-Hant': return String(n);
    case 'de': return `${n}.`;
    case 'fr': return n === 1 ? '1re' : `${n}e`;
    case 'es': return `${n}.ª`;
    case 'pt': return `${n}ª`;
    default: {
      if (n >= 11 && n <= 13) return `${n}th`;
      switch (n % 10) {
        case 1: return `${n}st`;
        case 2: return `${n}nd`;
        case 3: return `${n}rd`;
        default: return `${n}th`;
      }
    }
  }
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Counts DAYS prayed this week, not prayer sessions. v1 added morning and
// evening separately (`(r.m?1:0)+(r.e?1:0)`), so finishing both prayers on
// the same day read "Two Days Strong! / Your 2nd prayer of the week" — wrong
// per user: morning + evening on one calendar day is ONE day. A day counts
// as prayed when it has at least one completed session (matching the day
// circles, which already used m || e).
function countPrayersThisWeek(
  recordOn: (k: string) => { m: boolean; e: boolean },
): { count: number; weekFlags: boolean[]; bothFlags: boolean[]; todayIdx: number } {
  const today = new Date();
  const todayIdx = today.getDay();             // 0 = Sunday
  const sunday = new Date(today);
  sunday.setDate(today.getDate() - todayIdx);
  const weekFlags: boolean[] = [];
  // bothFlags[i] = that day had BOTH morning AND evening done → a fully
  // completed day, which the calendar marks with the streak-fire glyph
  // (a partially-done day keeps the praying-hands glyph). Per user.
  const bothFlags: boolean[] = [];
  let count = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    const r = recordOn(dateKey(d));
    const prayedThatDay = r.m || r.e;
    weekFlags.push(prayedThatDay);
    bothFlags.push(r.m && r.e);
    if (i <= todayIdx && prayedThatDay) count += 1;
  }
  return { count, weekFlags, bothFlags, todayIdx };
}

// 10 morning headlines, rotated by calendar day so each morning reads fresh.
const MORNING_KEYS = [
  'weekly.morning.h1', 'weekly.morning.h2', 'weekly.morning.h3', 'weekly.morning.h4', 'weekly.morning.h5',
  'weekly.morning.h6', 'weekly.morning.h7', 'weekly.morning.h8', 'weekly.morning.h9', 'weekly.morning.h10',
];

interface Props {
  morning: boolean;
  /** The calendar day just prayed when it is NOT today (a make-up from the
   *  home week strip) — drives the day-complete hero for THAT day. */
  prayedYmd?: string;
  onOpenReminder: () => void;
  onBack: () => void;
  /** Open the Gospel & Psalm reader for a slot (the home-screen pair of cards). */
  onOpenGospelPsalm: (slot: 'morning' | 'evening') => void;
  /** Open a reading plan's detail page (the next-plan card). */
  onOpenPlan: (slug: string) => void;
  /** Full-screen quiz / puzzle collection, from the quiz card at the bottom. */
  onOpenQuiz: () => void;
  onOpenPuzzleCollection: () => void;
  /** Optional Next handoff straight into the 4-stage Daily Grace Walk (Stage 1 pre-lit). */
  onOpenGraceWalk?: () => void;
}

export default function WeeklyProgressView({
  morning, prayedYmd, onOpenReminder, onBack, onOpenGospelPsalm, onOpenPlan, onOpenQuiz, onOpenPuzzleCollection, onOpenGraceWalk,
}: Props) {
  const t = useT();
  const { lang } = useUILanguage();
  const insets = useSafeAreaInsets();
  const { recordOn, mDone, eDone, currentStreak } = usePrayer();
  const { count, weekFlags, bothFlags, todayIdx } = countPrayersThisWeek(recordOn);
  const accent = morning ? ROSE : LAV;
  // Reminders already active? (OS permission granted AND a daily slot enabled.)
  // If so, we hide the "Open Daily Verse Reminder" CTA entirely — no point
  // nudging a user who's already set up.
  // Two conditions, and BOTH are load-bearing.
  //
  // I broke this earlier today by gating on the schedule alone — "she already has
  // a reminder, stop offering one". That is wrong because `NotifMap` DEFAULTS ship
  // `morning.enabled: true` and `night.enabled: true`, and nothing in the app ever
  // writes `enabled: false` except the Profile toggles. So the schedule test is
  // TRUE for every user from the moment they install, the CTA stopped rendering
  // for everyone, and the entire full-screen reminder flow became unreachable —
  // including for the permission-denied users it exists for. "Has a schedule" is
  // not a fact about her; it is a fact about our defaults.
  //
  // What she has actually DONE is `configured` (she picked times) — that is the
  // flag that suppresses the time picker, and PrayerFlow branches on it so a
  // returning user is asked for the PERMISSION instead of for times she chose.
  // Here we only need "are reminders actually going to arrive": permission AND a
  // slot enabled. While notifications are off, the CTA stays.
  const { permissionGranted, settings } = useNotifications();
  const remindersOn = permissionGranted && (settings.morning.enabled || settings.night.enabled);

  // Day completion is what drives the hero + today's calendar glyph — NOT which
  // slot was just prayed. Per user: the FIRST prayer of the day (morning OR
  // evening) shows the growing sapling; once BOTH are done the day is complete
  // and we switch to the streak fire (hero + calendar). markDone() already ran
  // for the just-finished slot before this screen mounts, so these are current.
  // A make-up prayer reads THAT day's record instead (today's slots say nothing
  // about the Wednesday she just filled in).
  const prayedRec = prayedYmd ? recordOn(prayedYmd) : null;
  const dayComplete = prayedRec ? prayedRec.m && prayedRec.e : mDone && eDone;

  // Is today's Gospel & Psalm reading for this slot still outstanding? Only
  // picks the way-out's form now (quiet "Maybe later" link vs the Back pill) —
  // the cards themselves are the home-screen pair and always render. FROZEN
  // at mount: this screen is a snapshot of the session just finished, and a
  // midnight rollover while the user lingers must not morph it.
  const { ready: gpReady, todayFor } = useGospelsPsalms();
  const [showNext] = useState(() => {
    const gpSlot = todayFor(morning ? 'morning' : 'evening');
    return gpReady && !gpSlot.doneToday && !gpSlot.complete;
  });

  // Headline (resolves to a catalog key so every language renders its own form):
  //   • day complete (both done) → weekly milestone tier, regardless of which
  //     slot finished last — so finishing the 2nd prayer always reads as a
  //     "day done" celebration.
  //   • first prayer of the day is the MORNING one → a rotating fresh-morning
  //     affirmation (10 phrases by day).
  //   • first prayer of the day is the EVENING one → the neutral milestone tier
  //     (the morning phrases are morning-specific, so we don't use them at night).
  const headlineKey = dayComplete || !morning
    ? count >= 7 ? 'weekly.headline.perfect' :
      count >= 5 ? 'weekly.headline.onFire' :
      count >= 3 ? 'weekly.headline.halfway' :
      count === 2 ? 'weekly.headline.twoStrong' :
                    'weekly.headline.greatStart'
    : MORNING_KEYS[(new Date().getDate() - 1) % MORNING_KEYS.length];
  const headline = t(headlineKey);

  return (
    <View style={styles.root}>
      {/* Full-screen pink gradient + soft blurry blobs. Renders behind all
          content as a non-interactive backdrop. The blobs are oversized
          translucent circles that extend past the screen edges; their
          low opacity + scale + overlap blends them into the gradient with
          no hard color boundaries (no native blur lib needed). */}
      <BackgroundDecor morning={morning} />

      {/* Scroll container: hero + weekly card + reminder CTA + next card +
          Maybe later stack past ~740pt — on SE-class (4.7") screens the
          bottom CTAs fell off-screen with no way to reach them. Tall screens
          render identically (content shorter than the viewport → no scroll);
          the hero uses a dp height (38% of the window) because %-heights
          collapse inside a ScrollView's content container. */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 58 }]}
      >
      <StaggerReveal delay={0} distance={14} spring>
        <Text style={[styles.pageTitle, { marginTop: insets.top + 38 }]}>
          {headline}
        </Text>
      </StaggerReveal>

      {/* One translucent white card holding the lottie + the "Your Nth day"
          line + the weekday calendar (reference layout, per user). */}
      <StaggerReveal delay={130} distance={24} scaleFrom={0.93} spring style={styles.card}>
        <View style={styles.heroStage}>
          <AnimatedIllustration
            name={dayComplete ? 'streak_flame' : 'weekly_sprout'}
            size={156}
          />
        </View>

        {dayComplete && isStreakMilestone(currentStreak) && (
          <StaggerReveal delay={240} distance={10} scaleFrom={0.78} spring style={styles.milestoneRibbon}>
            <Text style={styles.milestoneRibbonText}>{t('milestone.streakBadge', { n: currentStreak })}</Text>
          </StaggerReveal>
        )}

        <Text style={styles.sub}>
          {t('weekly.subPrefix')} <Text style={[styles.subStrong, { color: accent }]}>{ordinalFor(lang, count)}</Text> {t('weekly.subSuffix')}
        </Text>

        <View style={styles.dayRow}>
          {DAY_LABELS.map((d, i) => {
            const isToday = i === todayIdx;
            const done = weekFlags[i];
            const both = bothFlags[i];
            const cell = (
              <View
                style={[
                  styles.dayCell,
                  done && styles.dayDone,
                  isToday && { borderWidth: 2, borderColor: accent },
                ]}
              >
                {done ? (
                  both ? <FireGlyph /> : <PrayingHandsGlyph color={accent} />
                ) : (
                  <Text style={styles.dayLetter}>{d}</Text>
                )}
              </View>
            );
            return isToday && done ? (
              <StaggerReveal key={i} delay={300} distance={8} scaleFrom={0.55} spring>
                {cell}
              </StaggerReveal>
            ) : (
              <React.Fragment key={i}>{cell}</React.Fragment>
            );
          })}
        </View>

        {!remindersOn && (
          <TouchableOpacity onPress={onOpenReminder} activeOpacity={0.85} style={[styles.reminderBtn, { backgroundColor: accent }]}>
            <View style={styles.reminderIcon}>
              <PrayingHandsGlyph color={accent} small />
              <View style={styles.reminderDot} />
            </View>
            <Text style={styles.reminderText}>{t('weekly.openReminder')}</Text>
            <ReminderToggleHint />
          </TouchableOpacity>
        )}
      </StaggerReveal>

      <StaggerReveal delay={220} distance={16}>
        {onOpenGraceWalk && (
          <View style={styles.graceWalkCard}>
            <View style={styles.graceWalkTop}>
              <View style={[styles.graceWalkBadge, { backgroundColor: morning ? '#FCEBF0' : '#EFEAF8' }]}>
                <Text style={[styles.graceWalkBadgeText, { color: accent }]}>
                  {t('weekly.graceWalk.badge', { n: 1 })}
                </Text>
              </View>
              <View style={styles.graceDotsRow}>
                <View style={styles.graceDotDone}>
                  <Feather name="check" size={11} color="#FFFFFF" />
                </View>
                <View style={[styles.graceDotNext, { backgroundColor: accent }]} />
                <View style={styles.graceDotIdle} />
                <View style={styles.graceDotIdle} />
              </View>
            </View>
            <View style={styles.graceWalkBody}>
              <View style={styles.graceWalkCopy}>
                <Text style={styles.graceWalkTitle}>{t('weekly.graceWalk.title')}</Text>
                <Text style={styles.graceWalkSub}>{t('weekly.graceWalk.sub')}</Text>
              </View>
              <Image source={CLAY_KEY} style={styles.graceWalkKey} resizeMode="contain" fadeDuration={0} />
            </View>
            <TouchableOpacity
              onPress={onOpenGraceWalk}
              activeOpacity={0.85}
              style={[styles.graceWalkCta, { backgroundColor: accent }]}
              accessibilityRole="button"
            >
              <Text style={styles.graceWalkCtaText}>{t('weekly.graceWalk.cta')}</Text>
              <Feather name="arrow-right" size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.nextWrap}>
          <GospelPsalmCards onOpen={onOpenGospelPsalm} />
        </View>
        <NextPlanCard onOpenPlan={onOpenPlan} style={styles.nextWrap} />

        {/* The home screen's quiz card, unchanged and in its own right — she has
            just finished praying, which is exactly when she has a minute for it
            (per user). Renders zero height when the CDN bank hasn't landed.
            -1 horizontal reconciles the card's own P (17) with this screen's 16;
            stacked cards whose edges miss by a pixel read as misaligned. */}
        <View style={styles.quizWrap}>
          <QuizChallengeCard onPress={onOpenQuiz} onOpenCollection={onOpenPuzzleCollection} />
        </View>

        {/* Way out. Same two forms as before — a quiet link while today's
            reading is still being offered, the white pill once it is done. */}
        {showNext ? (
          <TouchableOpacity onPress={onBack} hitSlop={12} style={styles.laterBtn}>
            <Text style={[styles.laterText, { color: accent }]}>{t('weekly.later')}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity onPress={onBack} activeOpacity={0.85} style={styles.backBtn}>
            <Text style={[styles.backText, { color: accent }]}>{t('weekly.back')}</Text>
          </TouchableOpacity>
        )}
      </StaggerReveal>
      </ScrollView>
    </View>
  );
}

// Background gradient + decorative blurry blobs. Sits in absoluteFill so
// content (hero, card, back) renders on top with no z-index ceremony.
// Morning/evening picks the palette: pink gradient + rose blobs for morning,
// lavender gradient + lav blobs for evening. Blob alphas pulled lighter per
// user — the circles were reading too solid against the gradient.
function BackgroundDecor({ morning }: { morning: boolean }) {
  const gradient = morning
    ? (['#FEF1F6', '#FBDCE9', '#F6C5DC', '#FCE1ED'] as const)                      // soft pinks, lighter than before
    : (['#F1EDF8', '#DDD2EF', '#C8B6E4', '#E5DBF4'] as const);                     // soft lavenders
  // Each blob's tint follows the palette. Alphas all pulled down a notch
  // (≤ 0.30) per user — the previous values (up to 0.55) made the circles
  // look like distinct shapes instead of soft washes.
  const blobs = morning
    ? {
        a: 'rgba(230,63,105,0.14)',                                                // ROSE @ 14 % (was 22)
        b: 'rgba(255,255,255,0.28)',                                               // white @ 28 % (was 32)
        c: 'rgba(249,168,201,0.28)',                                               // soft pink @ 28 % (was 45)
        d: 'rgba(252,217,232,0.32)',                                               // very-light pink @ 32 % (was 55)
        e: 'rgba(230,63,105,0.10)',                                                // ROSE @ 10 % (was 16)
      }
    : {
        a: 'rgba(134,107,192,0.14)',                                               // LAV @ 14 %
        b: 'rgba(255,255,255,0.28)',
        c: 'rgba(186,160,233,0.28)',                                               // soft lavender
        d: 'rgba(220,205,242,0.32)',                                               // very-light lavender
        e: 'rgba(134,107,192,0.10)',
      };
  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <LinearGradient
        colors={gradient}
        locations={[0, 0.35, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={[styles.blob, styles.blobA, { backgroundColor: blobs.a }]} />
      <View style={[styles.blob, styles.blobB, { backgroundColor: blobs.b }]} />
      <View style={[styles.blob, styles.blobC, { backgroundColor: blobs.c }]} />
      <View style={[styles.blob, styles.blobD, { backgroundColor: blobs.d }]} />
      <View style={[styles.blob, styles.blobE, { backgroundColor: blobs.e }]} />
    </View>
  );
}

// Streak-fire glyph for the calendar's fully-completed days (both prayers
// done). Small monochrome flame in the slot accent — distinct from the
// praying-hands used for partially-done days.
function FireGlyph({ color = '#F2722B' }: { color?: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        d="M12.8 2 C12.8 5.2 9.2 6.6 9.2 10.8 C8 9.8 7.6 8.2 7.6 8.2 C6.6 9.6 6 11.3 6 13.2 C6 16.95 8.69 20 12 20 C15.31 20 18 16.95 18 13.2 C18 10.2 16.2 7.6 15.2 6.2 C14.7 8 13.4 8.6 13.4 6.8 C13.4 5 13.2 3.4 12.8 2 Z"
        fill={color}
      />
      <Path
        d="M12 12 C12 13.6 10.8 14.4 10.8 16 C10.8 17.2 11.3 18.2 12 18.2 C12.7 18.2 13.2 17.2 13.2 16.2 C13.2 15 12 14.4 12 12 Z"
        fill="#FFE9A8"
      />
    </Svg>
  );
}

function PrayingHandsGlyph({ color, small }: { color: string; small?: boolean }) {
  const size = small ? 18 : 22;
  // Simple stylised praying hands (two leaf-like shapes meeting at center).
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M11.4 2.5 C9.8 2.8, 9 4.5, 9 7 L9 13 C9 15, 8.2 16.5, 6 17.5 L6 19 C6 20, 7 21, 8 21 L11.4 21 L11.4 2.5 Z"
        fill={color}
      />
      <Path
        d="M12.6 2.5 C14.2 2.8, 15 4.5, 15 7 L15 13 C15 15, 15.8 16.5, 18 17.5 L18 19 C18 20, 17 21, 16 21 L12.6 21 L12.6 2.5 Z"
        fill={color}
      />
    </Svg>
  );
}

// Coach hint: a finger keeps flipping the toggle ON (~2.9s loop) so the user
// notices they can open the daily reminder. Only rendered when reminders are OFF.
function ReminderToggleHint() {
  const reduceMotion = useReducedMotion();
  const screenActive = useScreenActive();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !screenActive) {
      cancelAnimation(t);
      t.value = 1;
      return;
    }
    t.value = withRepeat(withSequence(
      withTiming(0, { duration: 550 }),                                        // rest at OFF
      withTiming(1, { duration: 620, easing: Easing.inOut(Easing.cubic) }),    // finger flips it ON
      withTiming(1, { duration: 900 }),                                        // rest at ON
      withTiming(0, { duration: 0 }),                                          // reset to OFF
    ), -1, false);
    return () => cancelAnimation(t);
  }, [t, reduceMotion, screenActive]);
  const TRAVEL = 18;   // 40 track − 2×2 padding − 18 knob
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: t.value * TRAVEL }] }));
  const handStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: t.value * TRAVEL },
      { scale: interpolate(t.value, [0, 0.5, 1], [1, 0.84, 1]) },
    ],
  }));
  return (
    <View style={styles.reminderToggle}>
      <Animated.View style={[styles.reminderKnobAnim, knobStyle]} />
      <Animated.Text style={[styles.reminderHand, handStyle]}>{'\u{1F446}'}</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Base color is the lightest stop of the gradient so a flash of solid
  // background during initial paint matches the gradient's top-left.
  root: { flex: 1, backgroundColor: '#FBE5EF' },
  // Bottom padding so the last CTA clears the home indicator when the content
  // scrolls on small screens; on tall screens it's invisible whitespace.
  scrollContent: { paddingBottom: 58 },   // 28 → 58 (+30 per user); insets.bottom is added inline
  // Page headline — top of the screen, above the card (reference layout).
  pageTitle: {
    fontSize: 27,
    fontWeight: '600',                                                            // project rule: loraBold + 600 (700 → Android system sans)
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  // Both lotties render at ONE unified size (fire was 195.5 → -15 % per user).
  heroStage: { width: 190, height: 172, alignItems: 'center', justifyContent: 'center' },
  heroLottie: { width: 166, height: 166 },
  milestoneRibbon: {
    marginTop: 4,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: 'rgba(240,179,58,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(240,179,58,0.45)',
  },
  milestoneRibbonText: {
    fontSize: 13,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#9A6300',
    letterSpacing: 0.4,
  },
  placeholderTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    // Darker tag so it stays legible over the bright pink gradient.
    backgroundColor: 'rgba(30,27,46,0.32)',
  },
  placeholderText: { color: 'rgba(255,255,255,0.95)', fontSize: 13, fontWeight: '600' },
  // Decorative blobs — large, soft, translucent. Position is hand-tuned
  // so the colors stack pleasantly in the upper third (where the hero
  // shows through) and ease off below the card.
  blob: {
    position: 'absolute',
    borderRadius: 999,
  },
  // Blob positions + sizes only — backgroundColor is supplied inline by
  // BackgroundDecor so morning/evening palettes can swap without forking
  // five styles.
  blobA: { width: 380, height: 380, top: -110, right: -90 },
  blobB: { width: 460, height: 460, top: '8%', left: -200 },
  blobC: { width: 300, height: 300, top: '18%', right: -60 },
  blobD: { width: 360, height: 360, bottom: -80, left: -100 },
  blobE: { width: 240, height: 240, bottom: '12%', right: -50 },
  // Translucent white card (reference layout): lottie + "Your Nth day" line +
  // weekday calendar live together.
  //
  // borderRadius matches nextCard's 20 deliberately. At 24 against the Gospel
  // card's 20 the two stacked cards read as two different components rather
  // than one family — a 4px difference nobody can name but everybody sees.
  //
  // The vertical padding is doing the +25% height the design called for. The
  // card has no fixed height (content drives it), so the arithmetic is against
  // the reminders-ON stack, which is what this screen shows once a user has set
  // reminders — i.e. almost always after day one:
  //   lottie 166 + sub (11 + ~24) + dayRow (18 + 46) = 265
  //   old height ≈ 290, target 362, so 97 of padding: 48 top + 50 bottom.
  // With the reminder CTA visible the card is already much taller, so the same
  // 97px is a smaller proportional bump there. That is the right trade — the
  // reminders-ON state is the one being tuned.
  card: {
    marginTop: 32,                                                                // 22 → 32 (+10 px gap under the page title, per user)
    marginHorizontal: 16,
    backgroundColor: 'rgba(255,255,255,0.68)',
    borderRadius: 20,                                                             // 24 → 20, matching nextCard
    paddingHorizontal: 22,
    // −10 % on the card's total height (per user). With the reminder CTA showing —
    // the state he was looking at — the stack is lottie 166 + sub 45 + dayRow 56 +
    // CTA 82 = 349, so 447 − 45 = 402. The padding is the only knob (content
    // drives the height), and the 45 comes mostly off the BOTTOM because that is
    // where the visible empty space was: 31 below, 14 above.
    paddingTop: 34,                                                               // 48 → 34
    paddingBottom: 19,                                                            // 50 → 19
    alignItems: 'center',
  },
  dayRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    marginTop: 18,
  },
  // SQUARE (per user 2026-08-09 — it was 38×46). Width stays 38: seven of these
  // plus space-between already fill the card on an SE, so it is the height that
  // came down. The radius came down with it — at 38×38 with the old 13 the eye
  // calls it a circle, which is what the rectangle was avoiding.
  dayCell: {
    width: 38,
    height: 38,                                                                 // 46 → 38: SQUARE, per user
    borderRadius: 11,                                                           // 13 → 11 so a 38×38 box still reads as a square, not a circle
    borderWidth: 1.5,
    borderColor: 'rgba(30,27,46,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Completed day — yellow fill, no border. The accent "today" ring is added
  // inline only for the current day (replaces the old today-only style).
  dayDone: {
    borderWidth: 0,
    backgroundColor: '#F4D58A',
  },
  dayLetter: { fontSize: 14, color: TXTSUB, fontWeight: '700' },                  // 13 → 14 (+8 %); '600' → '700' bold, per user
  sub: {
    fontSize: 18,
    color: TXT,
    textAlign: 'center',
    marginTop: 21,                                                                // 6 → 11 → 21 (+10 px more below the lottie, per user)
  },
  subStrong: { fontWeight: '700' },
  reminderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 14,
    marginTop: 18,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10.8,                                                          // 18 → 10.8 (-40 % per user)
    marginHorizontal: -8,                                                        // bleed ~8 px each side past the card padding ≈ +5 % width (per user)
  },
  reminderIcon: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
  },
  reminderDot: {
    position: 'absolute', top: 4, right: 4,
    width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFE066',
  },
  reminderText: { flex: 1, fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
  reminderToggle: {
    width: 40, height: 22, borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.35)',
    justifyContent: 'center', alignItems: 'flex-end',
    paddingHorizontal: 2,
  },
  reminderKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
  reminderKnobAnim: { position: 'absolute', left: 2, top: 2, width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
  reminderHand: { position: 'absolute', left: 1, top: 11, fontSize: 20 },
  backBtn: {
    marginHorizontal: 16,
    marginTop: 50,                                                                // 50 px below the card per user (was pushed to screen bottom by a flex:1 spacer)
    height: 47.6,                                                                 // 56 → 47.6 (-15 % per user)
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.10,
    shadowRadius: 8,
    elevation: 3,
  },
  backText: { fontSize: 18, fontWeight: '700' },                                  // color set inline (morning → ROSE / evening → LAV)
  // The two next-step sections share the weekly card's 16-pt gutter; the 20
  // above each matches the gap the quiz card keeps below (its own paddingTop).
  graceWalkCard: {
    marginHorizontal: 16,
    marginTop: 18,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 18,
  },
  graceWalkTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  graceWalkBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  graceWalkBadgeText: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  graceDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  graceDotDone: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: GREEN_DONE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  graceDotNext: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  graceDotIdle: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E5DBD8',
  },
  graceWalkBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  graceWalkCopy: { flex: 1 },
  graceWalkTitle: {
    fontSize: 18,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  graceWalkSub: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 20,
    marginTop: 4,
  },
  graceWalkKey: {
    width: 52,
    height: 52,
  },
  graceWalkCta: {
    height: 48,
    borderRadius: BTN_RADIUS,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  graceWalkCtaText: {
    fontSize: 16,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  nextWrap: { marginHorizontal: 16, marginTop: 20 },
  quizWrap: { marginHorizontal: -1 },
  laterBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 6 },
  laterText: { fontSize: 15, fontWeight: '600' },
});
