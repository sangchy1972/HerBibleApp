import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Animated, { FadeIn, SlideInDown, Easing, useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import BadgeIcon from '../components/BadgeIcon';
import SignInSheet from '../components/SignInSheet';
import { ACHIEVEMENTS, achievementUi, localizedAchievementName, localizedAchievementRule, type Achievement } from '../constants/achievements';
import { useAchievements } from '../state/AchievementsContext';
import { useBadges } from '../state/BadgesContext';
import { useUILanguage } from '../state/UILanguageContext';
import type { LanguageCode } from '../state/TranslationsContext';
import { useAuth } from '../state/AuthContext';
import { useSheetSurface } from '../state/promptSurface';
import { localeFor } from '../i18n/locale';
import { useT } from '../i18n/useT';
import { BG, ROSE, GREEN_DONE, BTN_RADIUS, CARD_RADIUS, TXT, TXTSUB, P, FONTS } from '../constants/theme';
import type { RootStackScreenProps } from '../navigation/types';

// Pull a small numeric "label" from the badge condition so the inset reads
// "7", "30", "100%" etc. without having to ship extra fields per badge.
function labelFor(a: Achievement): string | null {
  const c = a.condition;
  switch (c.kind) {
    case 'prayerStreak':
    case 'readingStreak':
    case 'earlyBirdStreak':
    case 'allThreeStreaks':
    case 'activeYears':
      return String(c.days);
    case 'prayerCount':
    case 'chaptersRead':
    case 'notesCount':
    case 'highlightsCount':
    case 'highlightedBooks':
    case 'booksRead':
    case 'planCount':
    case 'storiesRead':
    case 'shareCount':
      return String(c.total);
    case 'planInWindow':
      return String(c.total);
    case 'readPercent':
      return `${c.percent}%`;
    default:
      return null;
  }
}

// How far the detail sheet starts below its resting position.
const SHEET_TRAVEL = 520;

export default function AchievementScreen({ navigation }: RootStackScreenProps<'Achievement'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { earned, newBadgeIds, markBadgesSeen } = useAchievements();
  const { prefetchAll } = useBadges();
  const { lang: uiLang } = useUILanguage();
  const langCode = uiLang as LanguageCode;

  // The ribbons clear when she LEAVES, not when she arrives. Clearing on entry
  // would wipe them before she has scrolled far enough to see the badge they
  // were pointing at. Snapshotted on mount so a badge unlocked while this very
  // screen is open doesn't pop a ribbon in and out mid-scroll.
  const ribbons = useMemo(() => new Set(newBadgeIds), []);   // eslint-disable-line react-hooks/exhaustive-deps
  // Via a ref, so the effect runs its cleanup ONCE on unmount. Depending on
  // `markBadgesSeen` directly would re-run — and therefore mark seen — every
  // time `earned` changed while the screen was still open.
  const seenOnExit = useRef(markBadgesSeen);
  seenOnExit.current = markBadgesSeen;
  useEffect(() => () => seenOnExit.current(), []);

  // First visit to this screen → pull all badge art from the CDN into the
  // local cache (the binary ships without it). No-op once cached / per launch.
  useEffect(() => { prefetchAll(); }, [prefetchAll]);
  const { user } = useAuth();
  const ui = achievementUi(langCode);
  const [detail, setDetail] = useState<Achievement | null>(null);
  const [showSignIn, setShowSignIn] = useState(false);

  const earnedList = useMemo(() => ACHIEVEMENTS.filter(a => !!earned[a.id]), [earned]);
  const lockedList = useMemo(() => ACHIEVEMENTS.filter(a => !earned[a.id]), [earned]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn} hitSlop={10}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{ui.title}</Text>
        <View style={{ width: 42, height: 42 }} />
      </View>

      {!user && (
        <View style={styles.signInBar}>
          <Text style={styles.signInText} numberOfLines={2}>{t('achievement.signInBar')}</Text>
          <TouchableOpacity style={styles.signInBtn} activeOpacity={0.85} onPress={() => setShowSignIn(true)}>
            <Text style={styles.signInBtnText}>{t('achievement.signInBtn')}</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 40 }]}
      >
        <SectionHeader title={ui.awarded} count={earnedList.length} accent />
        {earnedList.length === 0 ? (
          <Text style={styles.emptyHint}>{t('achievement.emptyHint')}</Text>
        ) : (
          <View style={styles.grid}>
            {earnedList.map(a => (
              <BadgeTile
                key={a.id}
                badge={a}
                count={earned[a.id]?.count || 1}
                locked={false}
                lang={langCode}
                isNew={ribbons.has(a.id)}
                newLabel={ui.newRibbon}
                onPress={() => setDetail(a)}
              />
            ))}
          </View>
        )}

        <View style={{ height: 32 }} />

        <SectionHeader title={ui.toCollect} count={lockedList.length} />
        <View style={styles.grid}>
          {lockedList.map(a => (
            <BadgeTile
              key={a.id}
              badge={a}
              count={1}
              locked
              lang={langCode}
              onPress={() => setDetail(a)}
            />
          ))}
        </View>
      </ScrollView>

      {detail && (
        <DetailSheet
          badge={detail}
          earnedAt={earned[detail.id]?.firstAwardedAt ?? null}
          count={earned[detail.id]?.count || 0}
          onClose={() => setDetail(null)}
          lang={langCode}
        />
      )}

      {showSignIn && <SignInSheet onClose={() => setShowSignIn(false)} />}
    </View>
  );
}

function SectionHeader({ title, count, accent }: { title: string; count: number; accent?: boolean }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>
        {title}
        <Text style={[styles.sectionCount, accent && { color: GREEN_DONE }]}>  ·  {count}</Text>
      </Text>
    </View>
  );
}

function BadgeTile({ badge, count, locked, lang, isNew = false, newLabel = 'NEW', onPress }: {
  badge: Achievement;
  count: number;
  locked: boolean;
  lang: LanguageCode;
  /** Earned since she last opened this screen. Locked badges never get it. */
  isNew?: boolean;
  newLabel?: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.82} style={styles.tileWrap}>
      <View style={styles.tileCard}>
        <BadgeIcon
          id={badge.id}
          iconKey={badge.iconKey}
          rarity={badge.rarity}
          size={82}
          locked={locked}
          count={count}
          label={labelFor(badge)}
          isNew={isNew && !locked}
          newLabel={newLabel}
        />
        <Text style={[styles.tileName, locked && styles.tileNameLocked]} numberOfLines={2}>
          {localizedAchievementName(badge, lang)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function DetailSheet({ badge, earnedAt, count, onClose, lang }: {
  badge: Achievement;
  earnedAt: number | null;
  count: number;
  onClose: () => void;
  lang: LanguageCode;
}) {
  const insets = useSafeAreaInsets();
  const t = useT();
  useSheetSurface(true);
  // Shared-value entrance, NOT `entering=`: Reanimated layout animations do not
  // reliably run inside an RN Modal on the new arch, and a Modal eats every
  // touch app-wide — so the old markup could leave this screen an input trap
  // with no escape on iOS (the dismiss target lived inside the animated view).
  // Same fix as RatePromptSheet; useAnimatedStyle DOES work in a Modal.
  const dim = useSharedValue(0);
  const ty = useSharedValue(SHEET_TRAVEL);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 180 });
    ty.value = withTiming(0, { duration: 360, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { dim.value = 1; ty.value = 0; }, 900);
    return () => clearTimeout(wd);
  }, [dim, ty]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const riseStyle = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      {/* Dismiss target OUTSIDE any animated wrapper — a blind tap always closes. */}
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={StyleSheet.absoluteFillObject} />
      <Animated.View style={[styles.sheetBackdrop, dimStyle]} pointerEvents="none" />
      <Animated.View
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 12, 24) }, riseStyle]}
      >
        <View style={styles.sheetHandle} />
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <BadgeIcon
            id={badge.id}
            iconKey={badge.iconKey}
            rarity={badge.rarity}
            size={108}
            locked={!earnedAt}
            count={count}
            label={labelFor(badge)}
          />
        </View>
        <Text style={styles.sheetName}>{localizedAchievementName(badge, lang)}</Text>
        <Text style={styles.sheetRule}>{localizedAchievementRule(badge, lang)}</Text>
        {earnedAt ? (
          <Text style={styles.sheetEarned}>
            {count > 1
              ? t('achievement.earnedOnCount', { date: new Date(earnedAt).toLocaleDateString(localeFor(lang)), count })
              : t('achievement.earnedOn', { date: new Date(earnedAt).toLocaleDateString(localeFor(lang)) })}
          </Text>
        ) : (
          <Text style={styles.sheetEarnedLocked}>{t('achievement.locked')}</Text>
        )}
        <TouchableOpacity onPress={onClose} activeOpacity={0.85} style={styles.sheetClose}>
          <Text style={styles.sheetCloseText}>{t('achievement.close')}</Text>
        </TouchableOpacity>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: P,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: BG,
  },
  headerBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Mirrors PlanScreen.heading ("My Plans") 1:1 per user — Lora bold @ 25.31.
  headerTitle: { fontSize: 24, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  signInBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: P,
    marginBottom: 8,
    borderRadius: CARD_RADIUS,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  signInText: { flex: 1, fontSize: 13.5, color: ROSE, fontFamily: FONTS.lato, letterSpacing: 0.3 },
  signInBtn: { backgroundColor: ROSE, paddingHorizontal: 18, paddingVertical: 9, borderRadius: BTN_RADIUS },
  signInBtnText: { color: '#fff', fontSize: 14, fontWeight: '700', fontFamily: FONTS.latoBold, letterSpacing: 0.4 },
  scroll: { paddingHorizontal: P - 5, paddingTop: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    marginBottom: 14,
    marginTop: 4,
  },
  // Mirrors ProfileScreen.sectionTitle (Faith Achievement / My Notes) 1:1.
  sectionTitle: { fontSize: 20, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  sectionCount: { color: TXTSUB, fontSize: 15.5, fontWeight: '700', fontFamily: FONTS.latoBold },
  emptyHint: {
    textAlign: 'center',
    color: TXTSUB,
    fontSize: 14.5,
    paddingVertical: 24,
    paddingHorizontal: 30,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  tileWrap: {
    width: '33.3333%',
    padding: 5,
  },
  tileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingTop: 12,
    paddingBottom: 11,
    minHeight: 144,
    justifyContent: 'flex-start',
  },
  tileName: {
    marginTop: 8,
    fontSize: 13.5,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
    lineHeight: 17.5,
    fontFamily: FONTS.latoBold,
    letterSpacing: 0.2,
  },
  tileNameLocked: { color: TXTSUB, fontWeight: '400', fontFamily: FONTS.lato },
  sheetBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,16,28,0.55)' },
  sheet: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    backgroundColor: '#FBF7F6',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 24,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 54, height: 4.5, borderRadius: 4,                                    // width +10 / height -10 % / marginTop -7 per user
    backgroundColor: 'rgba(30,27,46,0.18)',
    alignSelf: 'center', marginTop: -7, marginBottom: 6,
  },
  sheetName: {
    marginTop: 16, textAlign: 'center',
    fontSize: 22, fontWeight: '700', color: TXT,
  },
  sheetRule: {
    marginTop: 8, textAlign: 'center',
    fontSize: 15, color: TXTSUB, lineHeight: 22, paddingHorizontal: 6,
  },
  sheetEarned: { marginTop: 14, textAlign: 'center', fontSize: 13, color: ROSE, fontWeight: '600' },
  sheetEarnedLocked: { marginTop: 14, textAlign: 'center', fontSize: 14, color: TXTSUB },
  sheetClose: {
    marginTop: 22,
    backgroundColor: ROSE,
    borderRadius: BTN_RADIUS,
    paddingVertical: 15,
    alignItems: 'center',
  },
  sheetCloseText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
});
