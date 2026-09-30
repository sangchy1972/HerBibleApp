import React, { useEffect } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Modal, ImageBackground, useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import Animated, { Easing, useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, TXT, TXTSUB, FONTS, BTN_RADIUS } from '../../constants/theme';
import { useSheetSurface } from '../../state/promptSurface';

// The photo card (owner 2026-09-24: "we lack strong, illustrated popups —
// something like a 300×500 card that simply appears"). A centred card over a
// dim backdrop: a photo on top with a soft gradient, an eyebrow, a title, a
// short body, one filled CTA and one quiet text button. Hosts decide WHEN
// (through the nudge coordinator) and WHAT; this only draws.
//
// Mechanics follow QuizPromoHost: an RN <Modal> (a bare overlay inside a tab
// screen stops above the tab bar), entrance on SHARED VALUES — never
// `entering=`, which does not reliably run inside a Modal on the new
// architecture and would leave an invisible card swallowing every touch — with
// a watchdog that snaps it visible if the timing is dropped. The backdrop does
// NOT dismiss unless the host says so: these cards are meant to be answered.

export interface PromoCardProps {
  image: ImageSourcePropType;
  eyebrow?: string;
  title: string;
  body: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
  /** Hardware BACK / the × on the photo. Defaults to onSecondary. */
  onRequestClose?: () => void;
  /** Tapping the dim backdrop closes (default false — a strong card). */
  backdropDismiss?: boolean;
  /** CTA + eyebrow colour. */
  accent?: string;
  onImageError?: () => void;
}

// 384 = the old 320 + 20 % (owner 2026-09-30: "提醒的弹窗的宽度可以再加宽 20%").
// The cap only binds on wide phones; the winW - 40 clamp below keeps the same
// 20 pt gutters on an iPhone SE (335) or a 390 pt iPhone (350) as before.
const CARD_MAX_W = 384;

export default function PromoCard({
  image, eyebrow, title, body, primaryLabel, onPrimary, secondaryLabel, onSecondary,
  onRequestClose, backdropDismiss = false, accent = ROSE, onImageError,
}: PromoCardProps) {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const cardW = Math.min(CARD_MAX_W, winW - 40);
  const photoH = Math.round(cardW * 0.6);
  useSheetSurface(true);

  const close = onRequestClose ?? onSecondary;

  const dim = useSharedValue(0);
  const card = useSharedValue(0);
  useEffect(() => {
    dim.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) });
    card.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { dim.value = 1; card.value = 1; }, 900);
    return () => clearTimeout(wd);
  }, [dim, card]);
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: card.value,
    transform: [{ scale: 0.94 + 0.06 * card.value }],
  }));

  return (
    <Modal transparent visible statusBarTranslucent animationType="none" onRequestClose={close}>
      <View style={[styles.overlay, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={backdropDismiss ? close : undefined} />
        </Animated.View>
        <Animated.View style={[styles.card, { width: cardW, maxHeight: winH - 80 }, cardStyle]}>
          <ImageBackground source={image} style={{ height: photoH }} resizeMode="cover" onError={onImageError}>
            <LinearGradient colors={['rgba(20,16,28,0)', 'rgba(20,16,28,0.35)']} style={StyleSheet.absoluteFill} />
            <TouchableOpacity onPress={close} hitSlop={10} style={styles.close} accessibilityRole="button">
              <Feather name="x" size={18} color={TXT} />
            </TouchableOpacity>
          </ImageBackground>
          <View style={styles.text}>
            {!!eyebrow && (
              <Text style={[styles.eyebrow, { color: accent }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
            )}
            <Text style={styles.title} maxFontSizeMultiplier={1.3}>{title}</Text>
            <Text style={styles.body} maxFontSizeMultiplier={1.3}>{body}</Text>
            <TouchableOpacity style={[styles.cta, { backgroundColor: accent }]} activeOpacity={0.9} onPress={onPrimary} accessibilityRole="button">
              <Text style={styles.ctaText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{primaryLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.later} onPress={onSecondary} hitSlop={8} accessibilityRole="button">
              <Text style={styles.laterText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{secondaryLabel}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  dim: { backgroundColor: 'rgba(20,16,28,0.58)' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, overflow: 'hidden' },
  close: {
    position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center',
  },
  text: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 14 },
  eyebrow: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 6 },
  title: { fontSize: 22, lineHeight: 28, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, fontFamily: FONTS.lato, color: TXTSUB, marginBottom: 18 },
  cta: { borderRadius: BTN_RADIUS, paddingVertical: 14, alignItems: 'center' },
  ctaText: { color: '#FFFFFF', fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  later: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 12 },
  laterText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, letterSpacing: 0.3 },
});
