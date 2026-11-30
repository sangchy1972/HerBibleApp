import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import LottieView from 'lottie-react-native';
import { useSheetPan, SheetBackdrop } from '../shared/sheetPan';
import { useSheetSurface } from '../../state/promptSurface';
import { ROSE, GOLD, TXT, TXTSUB, P, FONTS, BTN_RADIUS } from '../../constants/theme';
import { useT } from '../../i18n/useT';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MilestoneRays, SparkBurst, StaggerReveal } from '../shared/CelebrationMotion';

// The moment a story is finished (dev-guide §11d): a small in-screen sheet —
// the day-done animation, one line saying it counted as a plan, Continue.
// Lighter than PlanDayDone on purpose (no progress bar, no share, no full
// screen). Standard sheet mechanics: dim + slide-up on shared values,
// swipe-down to dismiss, registered with the sheet surface; the parent
// mounts it only while open.
const LOTTIE_DAY_DONE = require('../../../assets/lottie/day-done.json');

export default function StoryDoneSheet({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const pan = useSheetPan(onClose, true);
  useSheetSurface(true);
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 36 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <View style={styles.lottieStage}>
            <MilestoneRays size={180} color={ROSE} haloColor="rgba(230,63,105,0.14)" style={StyleSheet.absoluteFillObject} />
            <SparkBurst triggerKey={1} color={ROSE} secondaryColor={GOLD} size={170} delay={120} style={StyleSheet.absoluteFillObject} />
            <LottieView source={LOTTIE_DAY_DONE} autoPlay loop style={styles.lottie} />
          </View>
          <StaggerReveal delay={140} distance={14} spring>
            <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('story.done.title')}</Text>
          </StaggerReveal>
          <StaggerReveal delay={230} distance={12}>
            <Text style={styles.body} maxFontSizeMultiplier={1.3}>{t('story.done.body')}</Text>
          </StaggerReveal>
          <StaggerReveal delay={320} distance={14} style={{ alignSelf: 'stretch' }}>
            <TouchableOpacity onPress={onClose} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('common.continue')}</Text>
            </TouchableOpacity>
          </StaggerReveal>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'transparent', justifyContent: 'flex-end', zIndex: 50 },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: P, paddingTop: 14, paddingBottom: 36, alignItems: 'center' },
  handle: { width: 50, height: 4.5, borderRadius: 3, backgroundColor: 'rgba(30,27,46,0.16)', alignSelf: 'center', marginTop: -7 },
  lottieStage: { width: 170, height: 150, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  lottie: { width: 140, height: 140 },
  title: { fontSize: 22, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginTop: 4, textAlign: 'center' },
  body: { fontSize: 14.5, lineHeight: 21, color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.3, marginTop: 8, textAlign: 'center', paddingHorizontal: 8 },
  cta: { alignSelf: 'stretch', height: 47, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center', marginTop: 22 },
  ctaText: { color: '#FFFFFF', fontSize: 17.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.2 },
});
