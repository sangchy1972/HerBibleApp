import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, TXT, TXTSUB, FONTS, CARD_RADIUS, BTN_RADIUS } from '../../constants/theme';
import { usePrayers } from '../../state/PrayersContext';
import { useTranslation } from '../../state/TranslationsContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { latestAnswered, isThanks } from '../../services/prayerJournal';
import { localizeReference } from '../../services/parseReference';
import { prayerDateLabel } from '../prayer/prayerFormat';
import { useT } from '../../i18n/useT';

// Profile → "God's Faithfulness" (handoff §4.4): the most recently answered
// prayer — what God did, in her words, and the day — under 1 Samuel 7:12's
// stone. Never a number: an answer is not a score, and prayers still open
// are not counted anywhere. Empty → the invitation and a way into the list.

export default function FaithfulnessCard({ onOpen }: { onOpen: (segment: 'answered' | 'praying') => void }) {
  const t = useT();
  const { lang } = useUILanguage();
  const { prayers } = usePrayers();
  const { current: translation } = useTranslation();
  const latest = latestAnswered(prayers);
  const reference = localizeReference(translation.code, '1 Samuel 7:12');

  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('profile.faithfulness.title')}</Text>
        <Text style={styles.sub} maxFontSizeMultiplier={1.3}>{reference}</Text>
      </View>
      {latest ? (
        <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => onOpen('answered')} accessibilityRole="button">
          <Text style={styles.eyebrow} maxFontSizeMultiplier={1.3}>
            {t(isThanks(latest) ? 'prayerJournal.thanksOn' : 'prayerJournal.answeredOn', { date: prayerDateLabel(latest.resolvedAt ?? latest.savedAt, lang) })}
          </Text>
          <Text style={styles.quote} numberOfLines={3} maxFontSizeMultiplier={1.3}>{latest.answerNote || latest.text}</Text>
          <View style={styles.more}>
            <Text style={styles.moreText} maxFontSizeMultiplier={1.2}>{t('profile.faithfulness.open')}</Text>
            <Feather name="chevron-right" size={16} color={ROSE} />
          </View>
        </TouchableOpacity>
      ) : (
        <View style={styles.card}>
          <Text style={styles.empty} maxFontSizeMultiplier={1.3}>{t('profile.faithfulness.empty')}</Text>
          <TouchableOpacity style={styles.btn} activeOpacity={0.9} onPress={() => onOpen('praying')} accessibilityRole="button">
            <Text style={styles.btnText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('profile.faithfulness.open')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { marginTop: 28, marginBottom: 14 },
  title: { fontSize: 19.85, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  sub: { fontSize: 13.5, color: TXTSUB, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4, marginTop: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, padding: 18 },
  eyebrow: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: ROSE, textTransform: 'uppercase', marginBottom: 10 },
  quote: { fontSize: 18, lineHeight: 28, color: TXT, fontFamily: FONTS.merriweather },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 12 },
  moreText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.4 },
  empty: { fontSize: 15.5, lineHeight: 23, color: TXTSUB, fontFamily: FONTS.lato, marginBottom: 14 },
  btn: { alignSelf: 'flex-start', paddingHorizontal: 18, height: 42, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 15, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
});
