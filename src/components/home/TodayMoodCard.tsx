import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { CARD_RADIUS, FONTS, ROSE, ROSE_WASH, TXT, TXTSUB } from '../../constants/theme';
import { useMoodCheckIn } from '../../state/MoodCheckInContext';
import { useUILanguage } from '../../state/UILanguageContext';
import { localeFor } from '../../i18n/locale';
import { useT } from '../../i18n/useT';
import MoodFace from '../mood/MoodFace';

// "Today's mood" on the home tab (owner 2026-09-24: after she records her
// mood she must be able to SEE it). One row, fixed 90 pt in every state (the
// frozen-touch-region rule): nothing logged → the daily ritual opens by hand
// (the only manual way in once the morning sheet was dismissed); logged →
// the clay face, the time, the note (or "Add a note"), tap → the day-detail
// sheet to review or edit. Plain white card, no shadow, no entrance of its
// own — the TabSection owns that.
const CARD_H = 90;

export default function TodayMoodCard({ ymd, onOpenDetail }: { ymd: string; onOpenDetail: () => void }) {
  const t = useT();
  const { lang } = useUILanguage();
  const { ready, entryFor, openPrompt } = useMoodCheckIn();
  const entry = entryFor(ymd);
  const eyebrow = t('moodToday.eyebrow').toUpperCase();

  if (!entry) {
    return (
      <TouchableOpacity
        style={styles.card}
        onPress={openPrompt}
        disabled={!ready}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t('moodCheckIn.input.title')}
      >
        <View style={styles.emptyDisc}><Feather name="smile" size={24} color={ROSE} /></View>
        <View style={styles.body}>
          <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{eyebrow}</Text>
          <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('moodCheckIn.input.title')}</Text>
          <Text style={styles.meta} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('moodToday.emptyMeta')}</Text>
        </View>
        <Feather name="chevron-right" size={22} color={TXTSUB} />
      </TouchableOpacity>
    );
  }

  // Entries migrated from the noteless v1 store carry at = 0 — no time then.
  let time = '';
  if (entry.at > 0) {
    try { time = new Date(entry.at).toLocaleTimeString(localeFor(lang), { hour: 'numeric', minute: '2-digit' }); } catch { time = ''; }
  }
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onOpenDetail}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`${t('moodToday.eyebrow')}: ${t(`mood.label.${entry.mood}`)}`}
    >
      <MoodFace mood={entry.mood} size={48} />
      <View style={styles.body}>
        <Text style={styles.eyebrow} numberOfLines={1} maxFontSizeMultiplier={1.3}>{time ? `${eyebrow} · ${time}` : eyebrow}</Text>
        <Text style={styles.title} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t(`mood.label.${entry.mood}`)}</Text>
        {/* Her note; else the verse she was shown; else the rose nudge to add a note. */}
        <Text style={[styles.meta, !entry.note && !entry.verse && styles.metaRose]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {entry.note || entry.verse?.ref || t('moodToday.addNote')}
        </Text>
      </View>
      <Feather name="chevron-right" size={22} color={TXTSUB} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    height: CARD_H, borderRadius: CARD_RADIUS, backgroundColor: '#FFFFFF',
    flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16,
  },
  emptyDisc: { width: 48, height: 48, borderRadius: 24, backgroundColor: ROSE_WASH, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  eyebrow: { fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, color: TXTSUB },
  title: { fontSize: 17, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, marginTop: 2 },
  meta: { fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, marginTop: 2 },
  metaRose: { color: ROSE },
});
