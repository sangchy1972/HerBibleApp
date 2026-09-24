import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import SilkGround from './SilkGround';
import { ROSE, TXT, CARD_RADIUS, FONTS } from '../../constants/theme';
import { GUIDED_TOPICS, dayNumberOf, topicName } from '../../constants/topics';
import { hasSeasonSignal, seasonTopicIds } from '../../constants/lifeSeasons';
import type { OnboardingAnswers } from '../../state/OnboardingContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { useT } from '../../i18n/useT';

// TouchPoints — the home entry to the topic pages (owner 2026-09-05, from
// his reference screenshot). Follows the home design system (dev-guide §1):
// in-card title at 20 Lora '600', meta at 14 Lato, radius 14, no shadow. The
// ONE deliberate departure is the ground: a silk-like pink→peach→cream
// gradient (owner: "苹果丝绸质感", pink/orange/yellow) instead of the white
// card (SilkGround — shared with the Gospel & Psalm cards since 2026-09-06).
// Chips are white-on-silk; copy is dark so the pastel never fights the text.
// "For your season" (owner 2026-09-24): when her onboarding answers say
// anything (topics / goal / age), the chips come from HER pool
// (constants/lifeSeasons) under a "For your season" eyebrow and a one-line
// note; otherwise the shared daily deal, as before.

interface Props {
  onOpenTopic: (id: string, personalized: boolean) => void;
  onSeeAll: () => void;
  /** Her questionnaire answers — personalizes the chips when present. */
  answers?: OnboardingAnswers;
  /** Local YMD; the chips re-deal when it changes (midnight, foreground). */
  todayYmd: string;
}

export default function TouchPointsCard({ onOpenTopic, onSeeAll, answers, todayYmd }: Props) {
  const t = useT();
  const { lang } = useUILanguage();
  const personalized = hasSeasonSignal(answers);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ids = useMemo(() => seasonTopicIds(answers, dayNumberOf()), [answers, todayYmd]);
  const questions = GUIDED_TOPICS.reduce((n, g) => n + g.questions, 0);

  return (
    <View style={styles.card}>
      <SilkGround />

      <Text style={styles.eyebrow}>{t(personalized ? 'touchpoints.seasonEyebrow' : 'touchpoints.eyebrow')}</Text>
      <Text style={styles.title}>{t('touchpoints.title')}</Text>

      <View style={styles.chips}>
        {ids.map(id => (
          <TouchableOpacity key={id} onPress={() => onOpenTopic(id, personalized)} activeOpacity={0.8} style={styles.chip} accessibilityRole="button">
            <Text style={styles.chipText} numberOfLines={1}>{topicName(id, lang)}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {personalized && (
        <Text style={styles.seasonNote} numberOfLines={2} maxFontSizeMultiplier={1.3}>{t('touchpoints.seasonNote')}</Text>
      )}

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
  seasonNote: { fontSize: 13, lineHeight: 18, fontFamily: FONTS.lato, color: TXT, opacity: 0.7, marginTop: -6, marginBottom: 14 },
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
