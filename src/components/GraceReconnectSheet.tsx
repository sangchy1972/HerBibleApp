import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, BackHandler } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import AnimatedIllustration from './shared/AnimatedIllustration';
import Animated from 'react-native-reanimated';
import { GestureDetector } from 'react-native-gesture-handler';
import { useSheetPan, SheetBackdrop } from './shared/sheetPan';
import { useSheetSurface } from '../state/promptSurface';
import { ROSE, LAV, GOLD_WASH, GOLD, TXT, TXTSUB, FONTS, BTN_RADIUS, CARD_RADIUS } from '../constants/theme';
import { useT } from '../i18n/useT';

// Gentle "Grace Reconnect" bottom sheet (PRD-5).
// Offered on StreakScreen when a returning user has an interrupted rhythm —
// never shames a reset; invites her back with today's prayer or lets Premium
// members use one of their 2 monthly instant Grace restores.

interface Props {
  hasPremium: boolean;
  graceRestoresLeft: number;
  onPrayNow: () => void;
  onInstantRestore: () => void;
  onUpgrade: () => void;
  onClose: () => void;
}

export default function GraceReconnectSheet({
  hasPremium,
  graceRestoresLeft,
  onPrayNow,
  onInstantRestore,
  onUpgrade,
  onClose,
}: Props) {
  useSheetSurface(true);
  const insets = useSafeAreaInsets();
  const t = useT();
  const pan = useSheetPan(onClose, true);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <View style={styles.root} pointerEvents="box-none">
      <SheetBackdrop onClose={onClose} />
      <GestureDetector gesture={pan.gesture}>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }, pan.sheetStyle]}>
          <View style={styles.handle} />
          <AnimatedIllustration name="onboarding_sunrise" size={132} style={{ marginBottom: 6 }} />
          <Text style={styles.title}>{t('graceReconnect.title')}</Text>
          <Text style={styles.body}>{t('graceReconnect.body')}</Text>

          <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.88} onPress={onPrayNow}>
            <Text style={styles.primaryBtnText}>{t('graceReconnect.prayNow')}</Text>
          </TouchableOpacity>

          {hasPremium && graceRestoresLeft > 0 ? (
            <TouchableOpacity style={styles.premiumBtn} activeOpacity={0.85} onPress={onInstantRestore}>
              <Feather name="shield" size={16} color={LAV} />
              <Text style={styles.premiumBtnText}>
                {t('graceReconnect.instantRestore', { n: graceRestoresLeft })}
              </Text>
            </TouchableOpacity>
          ) : !hasPremium ? (
            <TouchableOpacity style={styles.upgradeCard} activeOpacity={0.85} onPress={onUpgrade}>
              <View style={styles.upgradeIcon}>
                <Feather name="star" size={16} color={GOLD} />
              </View>
              <Text style={styles.upgradeText}>{t('graceReconnect.premiumHint')}</Text>
              <Feather name="chevron-right" size={16} color={TXTSUB} />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity style={styles.laterBtn} onPress={onClose} hitSlop={8}>
            <Text style={styles.laterText}>{t('common.notNow')}</Text>
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 75, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FBF7F6',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 22,
    paddingTop: 10,
    alignItems: 'center',
  },
  handle: {
    width: 48,
    height: 4.5,
    borderRadius: 4,
    backgroundColor: 'rgba(30,27,46,0.18)',
    marginBottom: 16,
  },
  iconBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(230,63,105,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 22,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
    textAlign: 'center',
  },
  body: {
    marginTop: 8,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    textAlign: 'center',
    marginBottom: 20,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    height: 50,
    borderRadius: BTN_RADIUS,
    backgroundColor: ROSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 17.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  premiumBtn: {
    marginTop: 10,
    alignSelf: 'stretch',
    height: 46,
    borderRadius: BTN_RADIUS,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: `${LAV}55`,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  premiumBtnText: {
    color: LAV,
    fontSize: 15.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  upgradeCard: {
    marginTop: 12,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  upgradeIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: GOLD_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: FONTS.lato,
    color: TXT,
  },
  laterBtn: { marginTop: 10, paddingVertical: 8 },
  laterText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB },
});
