import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, TextInput } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, ROSE_WASH, TXT, TXTSUB, BG, P, CARD_RADIUS, FONTS } from '../constants/theme';
import { GUIDED_TOPICS, TOPICS_INDEX, filterTopics, sortedTopics } from '../constants/topics';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import { showInterstitialAfterNavigation } from '../services/ads';
import type { RootStackScreenProps } from '../navigation/types';
import ContentFadeIn from '../components/shared/ContentFadeIn';

// All 161 topics under one search box. Chips, not rows — a topic is a word
// she recognises, and a wall of words scans faster than a list. Since the
// 2026-09-16 batch every topic has a question guide, so the "More topics"
// card (verse-list-only topics) is empty and simply does not render; it
// stays in the code for a future batch that adds topics faster than guides.
export default function TopicsScreen({ navigation }: RootStackScreenProps<'Topics'>) {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const [query, setQuery] = useState('');

  const guided = useMemo(() => filterTopics(lang, query, sortedTopics(lang, GUIDED_TOPICS)), [lang, query]);
  const more = useMemo(() => filterTopics(lang, query, sortedTopics(lang, TOPICS_INDEX.filter(x => !x.guided))), [lang, query]);
  const open = (id: string) => {
    try { logEvent('touchpoints_topic', { topic: id, source: 'all' }); } catch {}
    // Every forward step inside Topics is a page break (owner 2026-09-24 —
    // "browsing the whole module showed no ads"); presented after the push,
    // held to the global 60 s floor like everything else.
    showInterstitialAfterNavigation('topic_page');
    navigation.navigate('TopicGuide', { id });
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('topics.title')}</Text>
        <View style={styles.backBtn} />
      </View>

      <View style={styles.search}>
        <Feather name="search" size={18} color={TXTSUB} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('topics.search')}
          placeholderTextColor={TXTSUB}
          style={styles.searchInput}
          autoCorrect={false}
          returnKeyType="search"
          maxFontSizeMultiplier={1.3}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.close')}>
            <Feather name="x" size={18} color={TXTSUB} />
          </TouchableOpacity>
        )}
      </View>

      <ContentFadeIn style={styles.body}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled">
        {guided.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('topics.section.guided')}</Text>
            <View style={styles.chips}>
              {guided.map(x => (
                <TouchableOpacity key={x.id} onPress={() => open(x.id)} activeOpacity={0.8} style={[styles.chip, styles.chipGuided]}>
                  <Text style={[styles.chipText, styles.chipTextGuided]} numberOfLines={1}>{x.names[lang] || x.names.en}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        {more.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t('topics.section.more')}</Text>
            <View style={styles.chips}>
              {more.map(x => (
                <TouchableOpacity key={x.id} onPress={() => open(x.id)} activeOpacity={0.8} style={styles.chip}>
                  <Text style={styles.chipText} numberOfLines={1}>{x.names[lang] || x.names.en}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
        {guided.length === 0 && more.length === 0 && (
          <Text style={styles.empty}>{t('topics.empty')}</Text>
        )}
      </ScrollView>
      </ContentFadeIn>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  body: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 8 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: P, marginBottom: 12, paddingHorizontal: 14, height: 46,
    backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS,
  },
  searchInput: { flex: 1, fontSize: 15.5, fontFamily: FONTS.lato, color: TXT, paddingVertical: 0 },
  scroll: { paddingHorizontal: P, gap: 14 },
  card: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 16 },
  cardTitle: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: BG, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%' },
  chipGuided: { backgroundColor: ROSE_WASH },
  chipText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2 },
  chipTextGuided: { color: ROSE },
  empty: { textAlign: 'center', color: TXTSUB, fontSize: 15, fontFamily: FONTS.lato, marginTop: 24 },
});
