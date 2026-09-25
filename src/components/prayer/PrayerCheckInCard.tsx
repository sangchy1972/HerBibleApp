import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { ROSE, LAV, TXT, TXTSUB, FONTS, CARD_RADIUS, BTN_RADIUS } from '../../constants/theme';
import type { PrayerEntry, CheckInSince } from '../../services/prayerJournal';
import { useT } from '../../i18n/useT';

// The gentle check-in on an old prayer (handoff §4.6): at most one card, at
// the top of "Still praying", for the oldest entry that is due (30 days,
// then 60, then every 180). It asks "are you still praying about this?" —
// never "has God answered yet?" — with a fuzzy "over a month / three months /
// half a year / a year" line and no day count. × closes it for this visit
// only. In-app only in this release: no nudge, no notification.

const SINCE_KEY: Record<CheckInSince, string> = {
  month: 'prayerCheckIn.since.month',
  quarter: 'prayerCheckIn.since.quarter',
  halfYear: 'prayerCheckIn.since.halfYear',
  year: 'prayerCheckIn.since.year',
};

interface Props {
  prayer: PrayerEntry;
  since: CheckInSince;
  onContinue: () => void;
  onAnswered: () => void;
  onEntrust: () => void;
  onDismiss: () => void;
}

export default function PrayerCheckInCard({ prayer, since, onContinue, onAnswered, onEntrust, onDismiss }: Props) {
  const t = useT();
  return (
    <View style={styles.card}>
      <View style={styles.accent} />
      <TouchableOpacity onPress={onDismiss} style={styles.close} hitSlop={10} accessibilityRole="button">
        <Feather name="x" size={16} color={TXTSUB} />
      </TouchableOpacity>
      <Text style={styles.quote} numberOfLines={2} maxFontSizeMultiplier={1.3}>{prayer.text}</Text>
      <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('prayerCheckIn.title')}</Text>
      <Text style={styles.since} maxFontSizeMultiplier={1.3}>{t(SINCE_KEY[since])}</Text>
      <TouchableOpacity onPress={onContinue} style={styles.primary} activeOpacity={0.9} accessibilityRole="button">
        <Text style={styles.primaryText} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('prayerCheckIn.continue')}</Text>
      </TouchableOpacity>
      <View style={styles.row}>
        <TouchableOpacity onPress={onAnswered} style={styles.link} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.linkText, { color: ROSE }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('prayerCheckIn.answered')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onEntrust} style={styles.link} hitSlop={6} accessibilityRole="button">
          <Text style={[styles.linkText, { color: LAV }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{t('prayerCheckIn.entrust')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, padding: 18, paddingLeft: 22, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(230,63,105,0.16)' },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: ROSE },
  close: { position: 'absolute', top: 12, right: 12, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  quote: { fontSize: 15, lineHeight: 22, color: TXTSUB, fontFamily: FONTS.merriweather, marginBottom: 10, paddingRight: 28 },
  title: { fontSize: 18, lineHeight: 25, fontFamily: FONTS.loraBold, fontWeight: '600', color: TXT, marginBottom: 6 },
  since: { fontSize: 14.5, lineHeight: 21, color: TXTSUB, fontFamily: FONTS.lato, marginBottom: 14 },
  primary: { height: 46, borderRadius: BTN_RADIUS, backgroundColor: ROSE, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.4 },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 22, marginTop: 6 },
  link: { paddingVertical: 10, paddingHorizontal: 6 },
  linkText: { fontSize: 14.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
