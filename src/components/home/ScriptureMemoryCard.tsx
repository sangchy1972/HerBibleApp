import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import {
  ROSE, ROSE_WASH, TXT, TXTSUB, BG, CARD_RADIUS, BTN_RADIUS, FONTS, P, INK_06, GREEN_WASH, VERDICT_GREEN,
} from '../../constants/theme';
import { useScriptureMemory } from '../../state/ScriptureMemoryContext';
import { useT } from '../../i18n/useT';

const OPEN_BIBLE_CLAY = require('../../../assets/clay/open-bible.webp');

export default function ScriptureMemoryCard({
  verseRef,
  verseText,
  onPress,
}: {
  verseRef: string;
  verseText: string;
  onPress: () => void;
}) {
  const t = useT();
  const { streak, masteredCount, doneToday } = useScriptureMemory();

  return (
    <View style={styles.wrap}>
      <TouchableOpacity onPress={onPress} activeOpacity={0.88} style={styles.card}>
        <View style={styles.topRow}>
          <View style={styles.iconWrap}>
            <Image source={OPEN_BIBLE_CLAY} style={styles.iconImg} resizeMode="contain" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>{t('memory.home.kicker')}</Text>
            <Text style={styles.title} numberOfLines={1}>{t('memory.title')}</Text>
          </View>
          {doneToday ? (
            <View style={styles.donePill}>
              <Feather name="check" size={13} color={VERDICT_GREEN} />
              <Text style={styles.donePillText}>{t('memory.home.doneToday')}</Text>
            </View>
          ) : (
            <View style={styles.metaPill}>
              <Text style={styles.metaPillText}>
                {streak > 0
                  ? t('memory.streakDays', { n: streak })
                  : t('memory.home.paceBadge')}
              </Text>
            </View>
          )}
        </View>

        {!!verseText && (
          <View style={styles.quoteBox}>
            <Text style={styles.quoteText} numberOfLines={2}>“{verseText}”</Text>
            <Text style={styles.quoteRef} numberOfLines={1}>— {verseRef}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <Text style={styles.countText}>
            {t('memory.home.masteredCount', { n: masteredCount })}
          </Text>
          <View style={styles.ctaPill} pointerEvents="none">
            <Text style={styles.ctaText}>
              {t(doneToday ? 'memory.home.practiceAgain' : 'memory.home.start')}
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
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 12 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: ROSE_WASH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconImg: { width: 32, height: 32 },
  kicker: {
    fontSize: 14,
    fontFamily: FONTS.latoBold,
    fontWeight: '700',
    color: ROSE,
    letterSpacing: 0.2,
  },
  title: { fontSize: 17, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, marginTop: 1 },
  metaPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: ROSE_WASH,
  },
  metaPillText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE },
  donePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: GREEN_WASH,
  },
  donePillText: { fontSize: 12, fontFamily: FONTS.latoBold, fontWeight: '700', color: VERDICT_GREEN },
  quoteBox: {
    backgroundColor: BG,
    borderRadius: BTN_RADIUS,
    padding: 12,
    marginBottom: 12,
  },
  quoteText: { fontSize: 14.5, fontFamily: FONTS.merriweather, color: TXT, lineHeight: 22 },
  quoteRef: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXTSUB, marginTop: 5 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  countText: { fontSize: 13, fontFamily: FONTS.lato, color: TXTSUB },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ROSE,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: BTN_RADIUS,
  },
  ctaText: { color: '#FFFFFF', fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700' },
});
