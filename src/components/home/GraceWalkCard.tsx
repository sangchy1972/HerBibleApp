import React, { useCallback, useState } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import {
  BTN_RADIUS,
  CARD_RADIUS,
  FONTS,
  GREEN_DONE,
  P,
  ROSE,
  SURFACE_WARM,
  TXT,
  TXTSUB,
  VERDICT_GREEN,
} from '../../constants/theme';
import {
  countCompletedStages,
  emptyGraceWalkDay,
  loadGraceWalkDay,
  type GraceWalkDayState,
} from '../../services/graceWalkStorage';
import { usePrayer } from '../../state/PrayerContext';
import { useT } from '../../i18n/useT';

const CLAY_KEY = require('../../../assets/clay/game-key.webp');

export default function GraceWalkCard({ onPress }: { onPress: () => void }) {
  const t = useT();
  const { mDone, eDone } = usePrayer();
  const [dayState, setDayState] = useState<GraceWalkDayState>(() => ({
    ...emptyGraceWalkDay(),
    prayerLit: mDone || eDone,
  }));

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadGraceWalkDay().then(loaded => {
        if (!alive) return;
        setDayState({
          ...loaded,
          prayerLit: loaded.prayerLit || mDone || eDone,
        });
      });
      return () => { alive = false; };
    }, [mDone, eDone]),
  );

  const completed = countCompletedStages(dayState);
  const allDone = completed >= 4;

  const dots = [
    dayState.prayerLit,
    dayState.releaseDone,
    dayState.memoryDone,
    dayState.sealDone,
  ];
  const nextIdx = dots.findIndex(d => !d);

  return (
    <View style={styles.wrap}>
      <TouchableOpacity onPress={onPress} activeOpacity={0.88} style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {t('weekly.graceWalk.badge', { n: completed })}
            </Text>
          </View>
          <View style={styles.dotsRow}>
            {dots.map((done, idx) => (
              <View
                key={idx}
                style={[
                  styles.dot,
                  done
                    ? styles.dotDone
                    : idx === nextIdx
                      ? styles.dotNext
                      : styles.dotIdle,
                ]}
              >
                {done && <Feather name="check" size={10} color="#FFFFFF" />}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.bodyRow}>
          <View style={styles.copyCol}>
            <Text style={styles.title} numberOfLines={1}>{t('graceWalk.title')}</Text>
            <Text style={styles.sub} numberOfLines={2}>{t('graceWalk.subtitle')}</Text>
          </View>
          <Image source={CLAY_KEY} style={styles.keyIcon} resizeMode="contain" fadeDuration={0} />
        </View>

        <View style={styles.footer}>
          <Text style={[styles.statusText, allDone && styles.statusTextDone]} numberOfLines={1}>
            {t('graceWalk.progressPill', { n: completed })}
          </Text>
          <View style={styles.ctaPill} pointerEvents="none">
            <Text style={styles.ctaText}>
              {allDone ? t('graceWalk.cta.allDone') : t('weekly.graceWalk.cta')}
            </Text>
            <Feather name="arrow-right" size={14} color="#FFFFFF" />
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: P, paddingTop: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    padding: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  badge: {
    backgroundColor: '#FCEBF0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.4,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: GREEN_DONE },
  dotNext: { backgroundColor: ROSE, width: 10, height: 10, borderRadius: 5 },
  dotIdle: { backgroundColor: SURFACE_WARM, width: 9, height: 9, borderRadius: 4.5 },
  bodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  copyCol: { flex: 1 },
  title: {
    fontSize: 17.5,
    fontFamily: FONTS.loraBold,
    fontWeight: '600',
    color: TXT,
  },
  sub: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    lineHeight: 20,
    marginTop: 3,
  },
  keyIcon: {
    width: 48,
    height: 48,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusText: {
    fontSize: 13.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },
  statusTextDone: {
    color: VERDICT_GREEN,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ROSE,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: BTN_RADIUS,
  },
  ctaText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
  },
});
