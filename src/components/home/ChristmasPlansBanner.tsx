import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { BLACK, BTN_RADIUS, FONTS, IMAGE_RADIUS, ROSE } from '../../constants/theme';
import { PLAN_COVER_CDN_BASE } from '../../constants/plansApi';
import { useT } from '../../i18n/useT';

// Seasonal Christmas & Advent Plans banner on the Home screen.
// Full-width inside Home's horizontal padding (`P = 20` -> ~353×156pt, matching
// the ~320×150 ratio requested by the owner). Uses the real editorial Advent
// candle photograph with an instant bundled WebP fallback so there is zero
// flash even offline, clean left-side scrim, zero borders, zero glow shadows,
// and concise ≥14pt typography per docs/design-principles.md.
const BANNER_H = 156;
const BANNER_URI = `${PLAN_COVER_CDN_BASE}/xmas-home-banner.webp`;
const FALLBACK = require('../../../assets/xmas_home_banner.webp');

export default function ChristmasPlansBanner({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const [broken, setBroken] = useState(false);

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onOpen}
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={`${t('home.xmasBanner.title')}. ${t('home.xmasBanner.meta')}`}
    >
      {/* Bundled local WebP underneath so both iOS and Android paint instantly
          with zero flash even offline (Android ignores defaultSource). */}
      <Image source={FALLBACK} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
      {!broken && (
        <Image
          source={{ uri: BANNER_URI }}
          style={StyleSheet.absoluteFillObject}
          resizeMode="cover"
          onError={() => setBroken(true)}
        />
      )}
      <LinearGradient
        colors={['rgba(16,12,18,0.80)', 'rgba(16,12,18,0.46)', 'rgba(16,12,18,0.10)']}
        locations={[0, 0.56, 1]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFillObject}
        pointerEvents="none"
      />
      <View style={styles.content} pointerEvents="none">
        <View style={styles.topBlock}>
          <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t('home.xmasBanner.eyebrow')}
          </Text>
          <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.2}>
            {t('home.xmasBanner.title')}
          </Text>
        </View>
        <View style={styles.footRow}>
          <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {t('home.xmasBanner.meta')}
          </Text>
          <View style={styles.ctaPill}>
            <Text style={styles.ctaText} maxFontSizeMultiplier={1.15}>
              {t('home.xmasBanner.cta')}
            </Text>
            <Feather name="chevron-right" size={15} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    height: BANNER_H,
    borderRadius: IMAGE_RADIUS,
    overflow: 'hidden',
    backgroundColor: BLACK,
  },
  content: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
    justifyContent: 'space-between',
    maxWidth: '78%',
  },
  topBlock: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#F3D299',
    letterSpacing: 0.5,
  },
  title: {
    fontSize: 22,
    lineHeight: 27,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  footRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  meta: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.88)',
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
  },
  ctaText: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
