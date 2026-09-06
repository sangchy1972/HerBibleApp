import React, { useCallback } from 'react';
import { View, Text, SectionList, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import Glass from '../components/shared/Glass';
import ActivityRow from '../components/profile/ActivityRow';
import { BG, FONTS, P, TXT, TXTSUB } from '../constants/theme';
import { useActivityTimeline } from '../state/useActivityTimeline';
import { ymdOf, type ActivityDay, type ActivityItem } from '../state/activityTimeline';
import { useUILanguage, type UILanguageCode } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { localeFor } from '../i18n/locale';
import type { RootStackScreenProps } from '../navigation/types';

// Every day of activity, newest first — the "See all" behind Profile's
// three-row preview. One card per day; rows carry the clock time when the
// event was timestamped (prayers, moods, badges) and nothing when it only
// has a day (chapters marked, quiz sets, plan days).
function dayLabel(ymd: string, t: (k: string) => string, lang: UILanguageCode): string {
  const today = ymdOf(Date.now());
  const yesterday = ymdOf(Date.now() - 86_400_000);
  if (ymd === today) return t('pastVerses.today');
  if (ymd === yesterday) return t('pastVerses.yesterday');
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12);
  try {
    return date.toLocaleDateString(localeFor(lang), y === new Date().getFullYear()
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { year: 'numeric', month: 'short', day: 'numeric' });
  } catch { return ymd; }
}

export default function ActivityLogScreen({ navigation }: RootStackScreenProps<'ActivityLog'>) {
  const t = useT();
  const { lang } = useUILanguage();
  const insets = useSafeAreaInsets();
  const { days } = useActivityTimeline(365);

  const sections = days.map(d => ({ key: d.ymd, title: dayLabel(d.ymd, t, lang), data: [d] }));
  const renderDay = useCallback(({ item }: { item: ActivityDay }) => (
    <Glass style={styles.card}>
      {item.items.map((it: ActivityItem, i: number) => <ActivityRow key={it.key} item={it} trailing="time" border={i > 0} />)}
    </Glass>
  ), []);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.title} maxFontSizeMultiplier={1.3}>{t('activity.title')}</Text>
        <View style={styles.back} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={d => d.ymd}
        renderItem={renderDay}
        renderSectionHeader={({ section }) => <Text style={styles.day}>{section.title}</Text>}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 28 }]}
        ListEmptyComponent={<Text style={styles.empty}>{t('activity.empty')}</Text>}
        removeClippedSubviews={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, paddingTop: 6, paddingBottom: 8 },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', color: TXT, fontFamily: FONTS.loraBold },
  list: { paddingHorizontal: P, paddingTop: 4 },
  day: { marginTop: 18, marginBottom: 10, fontSize: 13, color: TXTSUB, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  card: { paddingVertical: 2 },
  empty: { marginTop: 48, textAlign: 'center', fontSize: 15, lineHeight: 22, color: TXTSUB, fontFamily: FONTS.lato, paddingHorizontal: 24 },
});
