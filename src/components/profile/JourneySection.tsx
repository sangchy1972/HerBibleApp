import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Glass from '../shared/Glass';
import ActivityRow from './ActivityRow';
import { FONTS, ROSE, TXT } from '../../constants/theme';
import { useT } from '../../i18n/useT';
import type { ActivityItem } from '../../state/activityTimeline';

// The Activity preview on Profile: the newest THREE things she did — a
// prayer, a mood, chapters read, a badge… — and a "See all" row into the
// day-by-day ActivityLog (owner 2026-09-06: "只展示三条，点 see more 进新界面").
// The card hides entirely while there is nothing to show.
export default function JourneySection({ items, onSeeAll }: { items: ActivityItem[]; onSeeAll: () => void }) {
  const t = useT();
  if (items.length === 0) return null;
  return (
    <>
      <Text style={styles.sectionTitle}>{t('profile.journey.title')}</Text>
      <Glass style={styles.card}>
        {items.map((it, i) => <ActivityRow key={it.key} item={it} trailing="date" border={i > 0} />)}
        <TouchableOpacity onPress={onSeeAll} style={styles.more} activeOpacity={0.7} accessibilityRole="button">
          <Text style={styles.moreText}>{t('profile.journey.seeAll')}</Text>
          <Feather name="chevron-right" size={16} color={ROSE} />
        </TouchableOpacity>
      </Glass>
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 19.85, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold,
    marginTop: 28, marginBottom: 14,
  },
  card: { paddingVertical: 2 },
  more: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingVertical: 13, borderTopWidth: 1, borderTopColor: 'rgba(30,27,46,0.05)',
  },
  moreText: { fontSize: 14, color: ROSE, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
