import React, { useEffect } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming, withDelay, cancelAnimation, Easing,
} from 'react-native-reanimated';
import LottieView from 'lottie-react-native';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, GOLD, TXT, TXTSUB, BG, P, BTN_RADIUS, FONTS } from '../constants/theme';
import { useT } from '../i18n/useT';
import { useUILanguage } from '../state/UILanguageContext';
import { localeFor } from '../i18n/locale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSheetSurface } from '../state/promptSurface';
import {
  AnimatedProgressBar,
  MilestoneRays,
  SparkBurst,
  StaggerReveal,
} from './shared/CelebrationMotion';

// "Well Done" moment after Mark-as-Complete in the Bible reader.
// Conditionally mounted by caller (`{wellDone && <ChapterDoneCelebration ... />}`)
// per dev-guide §2 rules 1 & 5 so no hidden Modal window can strand on iOS.
// Elevates automatically to a golden "Book Completed!" milestone ceremony
// (full-screen confetti + golden rays + 100% shimmering bar) when the user
// finishes the final unread chapter of any of the 66 books.
const LOTTIE_CONFETTI = require('../../assets/lottie/confetti.json');
const VERSES = [
  { refKey: 'wellDone.r1', textKey: 'wellDone.v1' },
  { refKey: 'wellDone.r2', textKey: 'wellDone.v2' },
  { refKey: 'wellDone.r3', textKey: 'wellDone.v3' },
  { refKey: 'wellDone.r4', textKey: 'wellDone.v4' },
  { refKey: 'wellDone.r5', textKey: 'wellDone.v5' },
] as const;

export default function ChapterDoneCelebration({
  visible,
  onClose,
  bookName,
  readCount,
  totalChapters,
  bookCompleted = false,
}: {
  visible: boolean;
  onClose: () => void;
  bookName?: string;
  readCount?: number;
  totalChapters?: number;
  bookCompleted?: boolean;
}) {
  useSheetSurface(visible);
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const badgeScale = useSharedValue(0.35);
  const badgeOpacity = useSharedValue(0);
  const checkRotate = useSharedValue(-28);

  useEffect(() => {
    if (!visible) return undefined;
    badgeScale.value = 0.35;
    badgeOpacity.value = 0;
    checkRotate.value = -28;
    badgeOpacity.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.quad) });
    badgeScale.value = withSpring(1, { damping: 9, stiffness: 210, mass: 0.9 });
    checkRotate.value = withDelay(90, withSpring(0, { damping: 10, stiffness: 220 }));
    const wd = setTimeout(() => {
      badgeOpacity.value = 1;
      badgeScale.value = 1;
      checkRotate.value = 0;
    }, 900);
    return () => {
      clearTimeout(wd);
      cancelAnimation(badgeScale);
      cancelAnimation(badgeOpacity);
      cancelAnimation(checkRotate);
    };
  }, [visible, badgeScale, badgeOpacity, checkRotate]);

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));
  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${checkRotate.value}deg` }],
  }));

  if (!visible) return null;

  const pick = VERSES[new Date().getDate() % VERSES.length];
  const dateLine = new Date().toLocaleDateString(localeFor(lang), { year: 'numeric', month: 'long', day: 'numeric' });
  const accent = bookCompleted ? GOLD : ROSE;
  const hasBookStats = Boolean(bookName && totalChapters && totalChapters > 0 && typeof readCount === 'number');
  const pct = hasBookStats ? Math.min(100, Math.round((readCount! / totalChapters!) * 100)) : 0;
  const prevPct = hasBookStats ? Math.max(0, Math.round(((readCount! - 1) / totalChapters!) * 100)) : 0;

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.root, { paddingBottom: insets.bottom + 34 }]}>
        {bookCompleted && (
          <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
            <LottieView
              source={LOTTIE_CONFETTI}
              autoPlay
              loop={false}
              style={StyleSheet.absoluteFillObject}
            />
          </View>
        )}

        <View style={styles.center}>
          <View style={styles.stage}>
            <MilestoneRays
              size={bookCompleted ? 250 : 210}
              color={accent}
              haloColor={bookCompleted ? 'rgba(240,179,58,0.22)' : 'rgba(230,63,105,0.14)'}
              style={StyleSheet.absoluteFillObject}
            />
            <SparkBurst
              triggerKey={1}
              color={accent}
              secondaryColor={bookCompleted ? ROSE : GOLD}
              size={bookCompleted ? 220 : 185}
              delay={100}
              style={StyleSheet.absoluteFillObject}
            />
            <Animated.View style={[styles.medal, { backgroundColor: accent }, badgeStyle]}>
              <View style={[styles.medalRing, { borderColor: bookCompleted ? 'rgba(240,179,58,0.32)' : 'rgba(230,63,105,0.22)' }]} />
              <Animated.View style={iconStyle}>
                <Feather name={bookCompleted ? 'award' : 'check'} size={46} color="#FFFFFF" />
              </Animated.View>
            </Animated.View>
          </View>

          <StaggerReveal delay={170} distance={18} spring style={styles.textBlock}>
            <Text style={styles.title}>
              {bookCompleted ? t('wellDone.bookCompleteTitle') : t('wellDone.title')}
            </Text>
            <View style={styles.divider} />
            <Text style={styles.subtitle}>{t('wellDone.subtitle')}</Text>

            {hasBookStats && (
              <View style={styles.bookProgressWrap}>
                <Text style={[styles.bookProgressLabel, bookCompleted && { color: GOLD }]}>
                  {t('wellDone.bookProgress', { book: bookName!, read: readCount!, total: totalChapters! })}
                </Text>
                <AnimatedProgressBar
                  pct={pct}
                  prevPct={prevPct}
                  delay={320}
                  duration={820}
                  color={accent}
                  height={9}
                  shimmer
                  style={styles.bookProgressBar}
                />
              </View>
            )}

            <Text style={styles.verseRef}>{t(pick.refKey)}</Text>
            <Text style={styles.verseText}>{t(pick.textKey)}</Text>
            <Text style={styles.date}>{dateLine}</Text>
          </StaggerReveal>
        </View>

        <StaggerReveal delay={340} distance={16} style={{ width: '100%' }}>
          <TouchableOpacity onPress={onClose} activeOpacity={0.9} style={[styles.cta, { backgroundColor: ROSE }]}>
            <Text style={styles.ctaText}>{t('wellDone.return')}</Text>
          </TouchableOpacity>
        </StaggerReveal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, paddingHorizontal: P + 8, paddingBottom: 34, paddingTop: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stage: {
    width: 220,
    height: 170,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medal: {
    width: 108, height: 108, borderRadius: 54, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: ROSE,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 6,
  },
  medalRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 54, borderWidth: 5, borderColor: 'rgba(230,63,105,0.22)',
    transform: [{ scale: 1.18 }],
  },
  textBlock: { alignItems: 'center', marginTop: 14, width: '100%' },
  title: {
    fontSize: 32, color: TXT, textAlign: 'center',
    fontFamily: FONTS.loraBold, fontWeight: '600',
  },
  divider: {
    width: 148, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(30,27,46,0.22)',
    marginTop: 14, marginBottom: 14,
  },
  subtitle: {
    fontSize: 18.5, color: TXT, textAlign: 'center',
    fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4,
  },
  bookProgressWrap: {
    width: '86%',
    alignItems: 'center',
    marginTop: 16,
  },
  bookProgressLabel: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.3,
    marginBottom: 7,
  },
  bookProgressBar: {
    width: '100%',
  },
  verseRef: {
    fontSize: 15, color: TXTSUB, marginTop: 18,
    fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.5,
  },
  verseText: {
    fontSize: 18, lineHeight: 28, color: TXT, textAlign: 'center',
    fontFamily: FONTS.lora, marginTop: 8, paddingHorizontal: 10,
  },
  date: {
    fontSize: 15, color: TXTSUB, marginTop: 16,
    fontFamily: FONTS.lato, letterSpacing: 0.4,
  },
  cta: {
    height: 54, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  ctaText: { color: '#FFFFFF', fontSize: 18, fontFamily: FONTS.sansBold, fontWeight: '700', letterSpacing: 0.4 },
});
