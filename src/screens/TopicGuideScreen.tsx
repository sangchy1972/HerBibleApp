import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList, ActivityIndicator } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROSE, INK_10, TXT, TXTSUB, BG, P, CARD_RADIUS, BTN_RADIUS, FONTS } from '../constants/theme';
import { bibleFocusFor, formatRef, topicName, type TopicPage, type TopicScripture } from '../constants/topics';
import { loadTopicPage, prefetchTopicPages } from '../services/topicsService';
import { useUILanguage } from '../state/UILanguageContext';
import { useT } from '../i18n/useT';
import { logEvent } from '../services/firebase';
import type { RootStackScreenProps } from '../navigation/types';
import { tallyRender } from '../services/renderStorm';
import ContentFadeIn from '../components/shared/ContentFadeIn';
import ChapterPreviewSheet from '../components/bible/ChapterPreviewSheet';
import { showInterstitialAfterNavigation } from '../services/ads';
import type { BibleFocus } from '../navigation/types';

// A topic page: what the word means (intro), the questions people actually
// ask about it, and the verses the tag library gathered — in that order, the
// way the owner described it ("先解读，再把相关的 verse 展示在下方"). The verse
// list can run to 150 cards, so the screen IS the list (FlatList) and the
// intro + questions ride in its header.
export default function TopicGuideScreen({ navigation, route }: RootStackScreenProps<'TopicGuide'>) {
  tallyRender('TopicGuideScreen');
  const { id } = route.params;
  const insets = useSafeAreaInsets();
  const t = useT();
  const { lang } = useUILanguage();
  const [page, setPage] = useState<TopicPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setPage(null);   // a language switch must not leave the old language's page up behind a silent failure
    loadTopicPage(lang, id)
      .then(p => {
        if (!alive) return;
        setPage(p);
        // The related chips below must open instantly too.
        void prefetchTopicPages(lang, p.related);
      })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [lang, id, attempt]);

  // A verse tap opens the chapter in a sheet first (ChapterPreviewSheet); the
  // reader only on "Enter Bible" — the Bible tab has no way back to a topic.
  const [preview, setPreview] = useState<BibleFocus | null>(null);
  const openInBible = useCallback((s: TopicScripture) => {
    try { logEvent('topic_verse_open', { topic: id, ref: `${s.book} ${s.chapter}:${s.from}` }); } catch {}
    setPreview(bibleFocusFor(s));               // canonical numbering; the sheet and the reader convert
  }, [id]);
  const enterBible = useCallback(() => {
    if (!preview) return;
    try { logEvent('topic_verse_enter', { topic: id, ref: `${preview.bookSlug} ${preview.chapter}:${preview.verseStart}` }); } catch {}
    setPreview(null);
    navigation.navigate('Tabs', { screen: 'bible', params: { focus: preview } });
  }, [preview, navigation, id]);

  const title = page?.title ?? topicName(id, lang);

  const header = (
    <View>
      <Text style={styles.title}>{title}</Text>
      {page?.intro ? <Text style={styles.intro}>{page.intro}</Text> : null}

      {page && page.questions.length > 0 && (
        <View style={styles.block}>
          <Text style={styles.sectionTitle}>{t('topic.questions')}</Text>
          <View style={styles.card}>
            {(page.questions ?? []).map((q, i) => (
              <TouchableOpacity
                key={q.id}
                onPress={() => { try { logEvent('topic_question', { topic: id, qid: q.id }); } catch {} navigation.navigate('TopicQuestion', { id, qid: q.id }); showInterstitialAfterNavigation('topic_page'); }}
                activeOpacity={0.7}
                style={[styles.qRow, i < page.questions.length - 1 && styles.qRowBorder]}
                accessibilityRole="button"
              >
                <Feather name="help-circle" size={20} color={ROSE} style={styles.qIcon} />
                <Text style={styles.qText}>{q.q}</Text>
                <Feather name="chevron-right" size={18} color={TXTSUB} />
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {page && page.verses.length > 0 && (
        <View style={[styles.block, { marginBottom: 4 }]}>
          <Text style={styles.sectionTitle}>{t('topic.verses')}</Text>
          <Text style={styles.sectionMeta}>{t('topic.verseCount', { n: page.verses.length })}</Text>
        </View>
      )}
    </View>
  );

  const footer = page && page.related.length > 0 ? (
    <View style={[styles.block, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={styles.sectionTitle}>{t('topic.related')}</Text>
      <View style={styles.chips}>
        {/* isFocused() flips false synchronously on the first dispatch, so a
            double tap pushes one topic, not two identical screens, and asks
            for one ad (review 2026-09-24). */}
        {page.related.map(r => (
          <TouchableOpacity key={r} onPress={() => { if (!navigation.isFocused()) return; navigation.push('TopicGuide', { id: r }); showInterstitialAfterNavigation('topic_page'); }} activeOpacity={0.8} style={styles.chip}>
            <Text style={styles.chipText} numberOfLines={1}>{topicName(r, lang)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  ) : <View style={{ height: insets.bottom + 24 }} />;

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Feather name="chevron-left" size={26} color={TXT} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{t('touchpoints.eyebrow')}</Text>
        <View style={styles.backBtn} />
      </View>

      {!page && !failed && (
        <View style={styles.center}><ActivityIndicator color={ROSE} /></View>
      )}
      {!page && failed && (
        <View style={styles.center}>
          <Feather name="wifi-off" size={28} color={TXTSUB} style={{ marginBottom: 12 }} />
          <Text style={styles.errorText}>{t('topic.error')}</Text>
          <TouchableOpacity onPress={() => setAttempt(a => a + 1)} style={styles.retry} activeOpacity={0.9}>
            <Text style={styles.retryText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('topic.retry')}</Text>
          </TouchableOpacity>
        </View>
      )}
      {page && (
        // The whole body drifts in once the page lands (owner 2026-09-12); the
        // key replays it for a language switch, a retry or a related topic.
        <ContentFadeIn key={`${lang}:${id}:${attempt}`} style={styles.body}>
        <FlatList
          data={page.verses}
          keyExtractor={(s) => `${s.book}-${s.chapter}-${s.from}`}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          windowSize={7}
          renderItem={({ item }) => (
            <TouchableOpacity onPress={() => openInBible(item)} activeOpacity={0.85} style={styles.verseCard} accessibilityRole="button">
              <Text style={styles.verseRef}>{formatRef(lang, item)}</Text>
              <Text style={styles.verseText}>{item.text}</Text>
            </TouchableOpacity>
          )}
        />
        </ContentFadeIn>
      )}
      {preview && <ChapterPreviewSheet focus={preview} onClose={() => setPreview(null)} onEnterBible={enterBible} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  body: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: P - 6, marginBottom: 4 },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontSize: 12.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: ROSE },
  scroll: { paddingHorizontal: P, paddingTop: 8 },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 12 },
  intro: { fontSize: 16, lineHeight: 25, fontFamily: FONTS.lato, color: TXT, opacity: 0.86, marginBottom: 8 },
  block: { marginTop: 22 },
  sectionTitle: { fontSize: 20, fontWeight: '600', fontFamily: FONTS.loraBold, color: TXT, marginBottom: 12 },
  sectionMeta: { fontSize: 14, fontFamily: FONTS.lato, color: TXTSUB, marginTop: -6, marginBottom: 10 },
  card: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 14 },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  qRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: INK_10 },
  qIcon: { marginTop: 1 },
  qText: { flex: 1, fontSize: 15.5, lineHeight: 22, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT },
  verseCard: { backgroundColor: '#FFFFFF', borderRadius: CARD_RADIUS, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  verseRef: { fontSize: 13, fontFamily: FONTS.latoBold, fontWeight: '700', color: ROSE, letterSpacing: 0.4, marginBottom: 6 },
  verseText: { fontSize: 16, lineHeight: 26, fontFamily: FONTS.merriweather, color: TXT },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%' },
  chipText: { fontSize: 14, fontFamily: FONTS.latoBold, fontWeight: '700', color: TXT, letterSpacing: 0.2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60 },
  errorText: { fontSize: 15, lineHeight: 22, color: TXTSUB, fontFamily: FONTS.lato, textAlign: 'center', marginBottom: 18 },
  retry: { backgroundColor: ROSE, borderRadius: BTN_RADIUS, paddingHorizontal: 22, height: 46, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontSize: 15.5, fontFamily: FONTS.latoBold, fontWeight: '700', letterSpacing: 0.3 },
});
