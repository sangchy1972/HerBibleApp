import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ROSE, TXT, CARD_RADIUS, FONTS } from '../../constants/theme';
import { GUIDED_TOPICS, QUESTIONS_PER_GUIDE, dayNumberOf, featuredTopicIds, topicName } from '../../constants/topics';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';

// TouchPoints — the home entry to the topic pages (owner 2026-09-05, from
// his reference screenshot). Follows the home design system (dev-guide §1):
// in-card title at 20 Lora '600', meta at 14 Lato, radius 14, no shadow. The
// ONE deliberate departure is the ground: a silk-like pink→peach→cream
// gradient (owner: "苹果丝绸质感", pink/orange/yellow) instead of the white
// card — three stacked gradients, the base wash plus two low-alpha sheens
// that cross it, which is what reads as folded fabric rather than a flat tint.
// Chips are white-on-silk; copy is dark so the pastel never fights the text.
const SILK_BASE = ['#FFDCE7', '#FFC3D3', '#FFCFB6', '#FFE6BF'] as const;
const SILK_SHEEN = ['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.32)', 'rgba(255,255,255,0)'] as const;
const SILK_WARM = ['rgba(255,176,105,0.34)', 'rgba(255,176,105,0)'] as const;

interface Props {
  onOpenTopic: (id: string) => void;
  onSeeAll: () => void;
}

export default function TouchPointsCard({ onOpenTopic, onSeeAll }: Props) {
  const t = useT();
  const { lang } = useUILanguage();
  const ids = useMemo(() => featuredTopicIds(dayNumberOf()), []);
  const questions = GUIDED_TOPICS.length * QUESTIONS_PER_GUIDE;

  return (
    <View style={styles.card}>
      <LinearGradient colors={[...SILK_BASE]} locations={[0, 0.42, 0.74, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <LinearGradient colors={[...SILK_SHEEN]} locations={[0, 0.38, 0.62, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <LinearGradient colors={[...SILK_WARM]} start={{ x: 1, y: 0 }} end={{ x: 0.35, y: 0.9 }} style={StyleSheet.absoluteFillObject} />

      <Text style={styles.eyebrow}>{t('touchpoints.eyebrow')}</Text>
      <Text style={styles.title}>{t('touchpoints.title')}</Text>

      <View style={styles.chips}>
        {ids.map(id => (
          <TouchableOpacity key={id} onPress={() => onOpenTopic(id)} activeOpacity={0.8} style={styles.chip} accessibilityRole="button">
            <Text style={styles.chipText} numberOfLines={1}>{topicName(id, lang)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.footer}>
        <Text style={styles.discover} numberOfLines={3} maxFontSizeMultiplier={1.3}>
          {t('touchpoints.discover', { topics: GUIDED_TOPICS.length, questions })}
        </Text>
        <TouchableOpacity onPress={onSeeAll} activeOpacity={0.85} style={styles.seeAll} accessibilityRole="button">
          <Text style={styles.seeAllText}>{t('touchpoints.seeAll')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: CARD_RADIUS, overflow: 'hidden',
    paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16,
  },
  eyebrow: {
    fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8,
    textTransform: 'uppercase', color: ROSE, marginBottom: 6,
  },
  title: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    // 0.72 → 0.88 (owner 2026-09-05: "再往纯白改一点点") — still lets a hint
    // of the silk through so the chips sit IN the card rather than on it.
    backgroundColor: 'rgba(255,255,255,0.88)', borderRadius: 999,
    paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%',
  },
  chipText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2 },
  footer: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.55)', paddingTop: 14,
  },
  discover: { flex: 1, fontSize: 14, lineHeight: 19, fontFamily: FONTS.lato, color: TXT, opacity: 0.8 },
  seeAll: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  seeAllText: { fontSize: 13.5, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.5, textTransform: 'uppercase' },
});
