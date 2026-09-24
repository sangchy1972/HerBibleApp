import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import LottieView from 'lottie-react-native';
import { ROSE, TXT, TXTSUB, BG, P, BTN_RADIUS, FONTS } from '../constants/theme';
import { useFalseFriends } from '../state/FalseFriendsContext';
import { useT } from '../i18n/useT';
import type { RootStackScreenProps } from '../navigation/types';
import ContentFadeIn from '../components/shared/ContentFadeIn';

// The deck's completion screen (spec §5): cards completed, how often the
// modern sense was chosen — "that is the point" — and the way into review.
// Re-reachable from the index.
const LOTTIE = require('../../assets/lottie/plan-congrats.json');

export default function FalseFriendsDoneScreen({ navigation }: RootStackScreenProps<'FalseFriendsDone'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { stats } = useFalseFriends();
  return (
    <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }]}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.close} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
        <Feather name="x" size={24} color={TXT} />
      </TouchableOpacity>
      <View style={styles.center}>
        <LottieView source={LOTTIE} autoPlay loop style={styles.lottie} />
        {/* The lines land one after another under the animation (90 ms steps). */}
        <ContentFadeIn delay={0}><Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('ff.done.title')}</Text></ContentFadeIn>
        <ContentFadeIn delay={90}><Text style={styles.line} maxFontSizeMultiplier={1.3}>{t('ff.done.cards', { n: stats.completed, total: stats.total })}</Text></ContentFadeIn>
        <ContentFadeIn delay={180}><Text style={styles.point} maxFontSizeMultiplier={1.3}>{t('ff.done.modern', { n: stats.modernChosen, total: stats.total })}</Text></ContentFadeIn>
      </View>
      <ContentFadeIn delay={270}>
        <TouchableOpacity onPress={() => navigation.popTo('FalseFriends')} style={styles.cta} activeOpacity={0.85} accessibilityRole="button">
          <Text style={styles.ctaText} maxFontSizeMultiplier={1.2}>{t('ff.done.review')}</Text>
        </TouchableOpacity>
      </ContentFadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG, paddingHorizontal: P },
  close: { alignSelf: 'flex-end', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  lottie: { width: 260, height: 156 },
  title: { fontSize: 28, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, textAlign: 'center', marginTop: 8 },
  line: { fontSize: 16, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.4, marginTop: 10 },
  point: { fontSize: 17.5, lineHeight: 26, fontFamily: FONTS.lato, color: TXT, textAlign: 'center', marginTop: 18 },
  cta: { height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center' },
  ctaText: { color: '#FFFFFF', fontSize: 19, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.2 },
});
