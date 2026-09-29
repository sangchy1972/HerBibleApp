import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { CARD_RADIUS, FONTS, LAV, ROSE, ROSE_WASH, TXT, TXTSUB } from '../../constants/theme';
import { usePrayers } from '../../state/PrayersContext';
import { useUILanguage, type UILanguageCode } from '../../state/UILanguageContext';
import { latestActivity, isThanks, type PrayerEntry, type PrayerStatus } from '../../services/prayerJournal';
import { prayerDateLabel } from '../prayer/prayerFormat';
import { useT } from '../../i18n/useT';

// "My Prayers" on the home tab (owner 2026-09-28: the journal needed a front
// door on the prayer screen). The same anatomy as Today's mood right above
// it — one row, fixed 90 pt in every state (the frozen-touch-region rule):
// nothing written → the invitation; else her most recently touched prayer,
// with the same status line the journal's own cards carry (never a count of
// what is still open — docs/handoff-prayer-journal.md §1). Plain white card,
// no shadow, no entrance of its own — the TabSection owns that.
const CARD_H = 90;

export default function PrayerJournalCard({ onOpen }: { onOpen: (segment: PrayerStatus) => void }) {
  const t = useT();
  const { lang } = useUILanguage();
  const { ready, prayers } = usePrayers();
  const latest = ready ? latestActivity(prayers) : null;
  const eyebrow = t('prayerJournal.title').toUpperCase();

  if (!latest) {
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => onOpen('praying')}
        disabled={!ready}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${t('prayerJournal.title')}. ${t('prayerJournal.add')}`}
      >
        <View style={styles.disc}><Feather name="sunrise" size={24} color={ROSE} /></View>
        <View style={styles.body}>
          <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
          <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('prayerJournal.add')}</Text>
          <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('prayerHome.emptyMeta')}</Text>
        </View>
        <Feather name="chevron-right" size={22} color={TXTSUB} />
      </TouchableOpacity>
    );
  }

  const accent = latest.status === 'entrusted' ? LAV : ROSE;
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onOpen(latest.status)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${t('prayerJournal.title')}: ${statusLine(latest, t, lang)}`}
    >
      <View style={styles.disc}><Feather name="sunrise" size={24} color={accent} /></View>
      <View style={styles.body}>
        <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
        {/* An answered prayer leads with what God did, in her words — the
            journal card and the Profile card do the same. */}
        <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {latest.status === 'answered' && !isThanks(latest) && latest.answerNote ? latest.answerNote : latest.text}
        </Text>
        <Text style={[styles.meta, { color: accent }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{statusLine(latest, t, lang)}</Text>
      </View>
      <Feather name="chevron-right" size={22} color={TXTSUB} />
    </TouchableOpacity>
  );
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

function statusLine(p: PrayerEntry, t: Translate, lang: UILanguageCode): string {
  const resolved = prayerDateLabel(p.resolvedAt ?? p.savedAt, lang);
  if (isThanks(p)) return t('prayerJournal.thanksOn', { date: resolved });
  if (p.status === 'answered') return t('prayerJournal.answeredOn', { date: resolved });
  if (p.status === 'entrusted') return t('prayerJournal.entrustedOn', { date: resolved });
  return t('prayerJournal.startedOn', { date: prayerDateLabel(p.savedAt, lang) });
}

const styles = StyleSheet.create({
  card: {
    height: CARD_H, borderRadius: CARD_RADIUS, backgroundColor: '#FFFFFF',
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16,
  },
  disc: { width: 48, height: 48, borderRadius: 24, backgroundColor: ROSE_WASH, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  eyebrow: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: TXTSUB },
  title: { fontSize: 17, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, marginTop: 2 },
  meta: { fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
});
